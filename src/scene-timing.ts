import { parseOverlay, type CueOrigin, type PreviewClock, type SceneOverlay } from "./overlay.js";
import { anchorSeconds, estimateBeats, spotlightOverlay, type Spotlight } from "./spotlight.js";
import { filmTimeOf, speedDuration, type SpeedStep } from "./speed.js";
import { msg } from "./msg.js";
import { eventEnd } from "./events.js";
import { durationFrames } from "./assemble.js";
import type { PageEvent } from "./page.js";
import type { SfxCue } from "./source.js";

type BeatText = { text: string; speech?: string; knownDuration?:number };
export type SpeechTiming = { starts: number[]; ends: number[]; spoken: number };

export function estimatedSpeech(beats: BeatText[], lead = 0, cps = 15): SpeechTiming {
  const { starts, ends } = estimateBeats(beats, lead, Number.isFinite(cps) && cps > 0 ? cps : 15);
  return { starts, ends, spoken: ends.at(-1) ?? 0 };
}

/** A transition uses the end of the departing scene. Keep the last recording clear of it. */
export function tailForTransition(tail: number | undefined, incoming?: { duration: number }): number {
  return Math.max(tail ?? 0.4, incoming ? incoming.duration + 0.15 : 0);
}

/** Numeric stops already use playback seconds. Only a recording mark follows an edit. */
export function freezeSecond(scene: { freezeAt?: number; freezeMark?: string }, speed?: SpeedStep[]) {
  return scene.freezeMark && scene.freezeAt !== undefined && speed?.length
    ? filmTimeOf(speed, scene.freezeAt) : scene.freezeAt;
}

/** A moving clip includes its closing boundary. A still has only the displayed instant. */
export function visibleMarkSecond(scene: {freezeAt?: number; speed?: SpeedStep[]}, clip: number, duration: number) {
  const local = filmTimeOf(scene.speed ?? [], clip);
  if (scene.freezeAt !== undefined) return Math.abs(scene.freezeAt - local) < 1e-8 ? 0 : undefined;
  return local >= 0 && local <= duration ? local : undefined;
}

type EventClock = { events: PageEvent[]; tail: number; fps: number; forecast?: Set<string> };

/** A percentage needs the extent of every parallel track before the
 * overlay itself can contribute a hold. Only ordinary scenes use events. */
export function contentDuration(scene: { duration?: number; sfx?: SfxCue[] }, spoken: number,
  { events, tail, fps, forecast }: EventClock) {
  const seconds = Math.max(scene.duration ?? 0, spoken + tail, eventEnd(events, tail, scene.sfx, forecast));
  return durationFrames(seconds, fps) / fps;
}

/** Resolve both forms of scene overlay against one speech timeline. */
export function timedOverlay(scene: {
  freezeAt?: number; freezeMark?: string;
  sfx?: SfxCue[];
  duration?: number; video?: unknown; overlayRaw?: import("./source.js").PitchScene["overlayRaw"]; overlay?: SceneOverlay; spotlight?: Spotlight[]; speed?: SpeedStep[];
}, timing: SpeechTiming, materialDuration = 0, previewBeats?:BeatText[], tracks?: EventClock) {
  const { starts, ends, spoken } = timing;
  const parallel = tracks?.events.length ? tracks : undefined;
  const span = (speed: SpeedStep[], speech: number) => parallel
    ? contentDuration(scene, Math.max(speech, materialDuration ? speedDuration(speed, materialDuration) : 0), parallel)
    : Math.max(speech, scene.duration ?? 0, materialDuration);
  // Place the edit on the original clip. Its own slowdown may then
  // extend playback, before any title, sound or outgoing hold is added.
  let duration = span(scene.speed ?? [], spoken);
  const resolve=(anchor:string)=>anchorSeconds(anchor,starts,duration,ends);
  const clock:PreviewClock|undefined=previewBeats?{resolve,spoken,minimumDuration:span(scene.speed ?? [], 0),
    unknown:previewBeats.map((beat,i)=>beat.knownDuration===undefined?ends[i]!-starts[i]!:0)}:undefined;
  const preview=clock?{clock,origins:new Map<object,CueOrigin>()}:undefined;
  const { overlayRaw: raw, overlay: authored, spotlight } = scene;
  const overlayAt = (speed: SpeedStep[]) => {
    if (parallel && speed.length && materialDuration) {
      duration = span(speed, spoken);
      if (clock) clock.minimumDuration = span(speed, 0);
    }
    if (!raw) return authored;
    const json = typeof raw === "string" ? raw : JSON.stringify(JSON.parse(raw.json, (key, value) =>
      key === "at" && typeof value === "string" && Object.hasOwn(raw.marks, value)
        ? filmTimeOf(speed, raw.marks[value]!) : value));
    const source=preview?.clock.variableSpeed&&typeof raw!=="string"?JSON.parse(raw.json):undefined;
    return parseOverlay(json,resolve,preview?{clock:preview.clock,source,marks:typeof raw==="string"?undefined:raw.marks,
      remember:preview.origins}:"resolved");
  };
  const resolved = spotlight?.length
    ? spotlightOverlay(spotlight, overlayAt, { starts, ends, duration, video: Boolean(scene.video), preview })
    : { overlay: overlayAt([]), compiled: undefined };
  const speed = resolved.compiled?.speed.length ? resolved.compiled.speed : scene.speed;
  return { ...resolved, contentDuration: parallel ? duration : undefined, speed, freezeAt: freezeSecond(scene, speed),
    variableSpeed:clock?.variableSpeed,requiredClipTime:clock?.requiredClipTime };
}

/** An unvoiced, unfrozen take supplies its own duration unless the author gives one. */
export function naturalClipDuration(scene: {
  video?: unknown; beats: unknown[]; duration?: number; freezeAt?: number; trim?: { from: number; to?: number };
}, sourceDuration: () => number): number {
  if (!scene.video || scene.beats.length || scene.duration !== undefined || scene.freezeAt !== undefined) return 0;
  return clipLength(sourceDuration(),scene.trim);
}

export function clipLength(whole:number, trim?:{from:number;to?:number}) {
  return Math.max(0, Math.min(trim?.to ?? whole, whole) - (trim?.from ?? 0));
}

/** A freeze selects an instant of the edited source, before tail padding.
 * The decoder may need to hold its last sample until this interval ends. */
export function playbackSeconds(piece:number, {speed,freezeAt,id}:{id:string; speed?:SpeedStep[]; freezeAt?:number}) {
  const end = speedDuration(speed ?? [],piece);
  if (freezeAt !== undefined && freezeAt >= end) throw new Error(msg("build.freezePast", {id}));
  return end;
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
