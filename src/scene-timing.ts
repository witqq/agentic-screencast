import { parseOverlay, type SceneOverlay } from "./overlay.js";
import { anchorSeconds, estimateBeats, spotlightOverlay, type Spotlight } from "./spotlight.js";
import type { SpeedStep } from "./speed.js";

type BeatText = { text: string; speech?: string };
export type SpeechTiming = { starts: number[]; ends: number[]; spoken: number };

export function estimatedSpeech(beats: BeatText[], lead = 0, cps = 15): SpeechTiming {
  const { starts, ends } = estimateBeats(beats, lead, cps);
  return { starts, ends, spoken: ends.at(-1) ?? 0 };
}

/** A transition uses the end of the departing scene. Keep the last recording clear of it. */
export function tailForTransition(tail: number | undefined, incoming?: { duration: number }): number {
  return Math.max(tail ?? 0.4, incoming ? incoming.duration + 0.15 : 0);
}

/** Resolve both forms of scene overlay against one speech timeline. */
export function timedOverlay(scene: {
  duration?: number; video?: unknown; overlayRaw?: unknown; overlay?: SceneOverlay; spotlight?: Spotlight[]; speed?: SpeedStep[];
}, timing: SpeechTiming, materialDuration = 0) {
  const { starts, ends, spoken } = timing;
  const duration = Math.max(spoken, scene.duration ?? 0, materialDuration);
  const overlay = scene.overlayRaw
    ? parseOverlay(String(scene.overlayRaw), anchor => anchorSeconds(anchor, starts, duration, ends)) : scene.overlay;
  const resolved = scene.spotlight?.length
    ? spotlightOverlay(scene.spotlight, overlay, { starts, ends, duration, video: Boolean(scene.video) })
    : { overlay, compiled: undefined };
  return { ...resolved, speed: resolved.compiled?.speed.length ? resolved.compiled.speed : scene.speed };
}

/** An unvoiced, unfrozen take supplies its own duration unless the author gives one. */
export function naturalClipDuration(scene: {
  video?: unknown; beats: unknown[]; duration?: number; freezeAt?: number; trim?: { from: number; to?: number };
}, sourceDuration: () => number): number {
  if (!scene.video || scene.beats.length || scene.duration !== undefined || scene.freezeAt !== undefined) return 0;
  const whole = sourceDuration();
  return Math.max(0, Math.min(scene.trim?.to ?? whole, whole) - (scene.trim?.from ?? 0));
}

export function firstFrameAt(second: number, fps: number): number {
  const frame = Math.ceil(second * fps);
  if ((frame - 1) / fps >= second) return frame - 1;
  return frame / fps < second ? frame + 1 : frame;
}

/** A mark computed from cuts and speed spans may differ from a beat by a
 * few floating-point units. Resolve both against the renderer's speech clock. */
export function eventFrame(second: number, starts: readonly number[], frames: number, fps: number): number {
  const time = starts.find(start => Math.abs(start - second) < 1e-10) ?? second;
  return Math.max(0, Math.min(frames - 1, firstFrameAt(time, fps)));
}

/** Seek between frames so the decoder returns the requested frame even at fractional rates. */
export function filmFrameSeek(sceneStart: number, frame: number, fps: number): number {
  return Math.max(0, (Math.round(sceneStart * fps) + frame - 0.5) / fps);
}

/** A beat owns frames at or after its start and strictly before its end. */
export function beatFrameRange(start: number, end: number, frames: number, fps: number) {
  const first = Math.max(0, firstFrameAt(start, fps));
  const last = Math.min(frames - 1, firstFrameAt(end, fps) - 1);
  return last < first ? null : { first, last };
}

export function beatSampleFrames(start: number, end: number, frames: number, fps: number): number[] {
  const range = beatFrameRange(start, end, frames, fps);
  if (!range) return [];
  return [...new Set([0.15, 0.5, 0.85].map(fraction => Math.max(range.first, Math.min(range.last,
    Math.round((start + (end - start) * fraction) * fps)))))];
}
