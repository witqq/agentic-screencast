import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { durationFrames, overlapFrames } from "./assemble.js";
import type { Pitch, VoiceData } from "./source.js";
import { resolveEvents } from "./events.js";
import { speechFor } from "./speech.js";
import { recordingPath, requireRecording } from "./voice/recorded.js";
import { estimatedSpeech, naturalClipDuration, tailForTransition, timedOverlay, visibleMarkSecond } from "./scene-timing.js";
import { sceneDuration, snapFrames, stageFrame } from "./scene-stage.js";
import { requireClipTime, speedDuration, stepEnd } from "./speed.js";
import { cameraTake, clipMarks, mediaDuration, needsTakeGeometry } from "./video-material.js";
import { marksOf, trimMarks } from "./marks.js";
import { takeOverlay } from "./frame-composition.js";
import { detectTempo } from "./tempo.js";
import { msg } from "./msg.js";

/** The recorder can be part-way through a scene. Read only the takes already present.
 * No engine commands, synthesis, voice cache or credential lookup in a source preview. */
function recordedDuration(speech: string, voice?: VoiceData | null) {
  if (voice?.engine !== "recorded" || !existsSync(recordingPath(speech, voice))) return;
  const seconds = mediaDuration(requireRecording(speech, voice));
  if (!(seconds > 0 && Number.isFinite(seconds))) throw new Error("Cannot determine recording duration.");
  return seconds;
}

/** Resolve the scene once for frame capture, the visual script and recording previews. */
export function previewScene(pitch: Pitch, index: number, root: string, clock: number, isolated: boolean,
  voice?: VoiceData | null) {
  const scene: Pitch["scenes"][number] & {contentDuration?:number} = { ...pitch.scenes[index]! };
  const { width, height, fps } = stageFrame(pitch);
  const page = resolve(root, scene.page);
  const whole = scene.video ? mediaDuration(page) : 0;
  const cut = scene.trim?.from ?? 0;
  const piece = Math.min(whole, scene.trim?.to ?? whole) - cut;
  if (scene.video && !(piece > 0)) throw new Error(msg("build.trimPast", { id: scene.id, from: cut, whole: whole.toFixed(2) }));
  const beats = scene.beats.map(beat => {
    if (!scene.eventCues?.length) return { ...beat, knownDuration: undefined };
    const speech = beat.speech ?? speechFor(voice?.rules ?? pitch.pronounce, beat.text, root);
    return { ...beat, speech, knownDuration: recordedDuration(speech, voice) };
  });
  const estimated = beats.map(beat => beat.knownDuration === undefined);
  const timing = estimatedSpeech(beats, scene.speechAt, Number(voice?.cps ?? pitch.previewCps ?? pitch.cinematicFilm?.voice?.cps));
  const into = pitch.scenes[index + 1]?.transition ?? pitch.selection?.outgoing;
  const events = resolveEvents(scene, timing, root);
  const tail = tailForTransition(scene.tail ?? pitch.tail, into);
  const natural = naturalClipDuration(scene, () => whole);
  const resolved = timedOverlay(scene, timing, natural, undefined, { events, tail, fps });
  if (events.length) scene.contentDuration = resolved.contentDuration;
  scene.speed = resolved.speed;
  scene.freezeAt = resolved.freezeAt;
  if (scene.video && scene.speed?.length) requireClipTime(stepEnd(scene.speed.at(-1)!), piece);
  const length = speedDuration(scene.speed ?? [], piece);
  if (scene.video && scene.freezeAt !== undefined && scene.freezeAt >= length)
    throw new Error(msg("build.freezePast", { id: scene.id }));
  const extra = scene.cinematic !== undefined ? pitch.cinematicFilm?.scenes[scene.cinematic]?.material.marks : undefined;
  const capture = scene.video ? clipMarks(marksOf(page), extra) : undefined;
  const take = capture && needsTakeGeometry(scene.autoZoom, resolved.overlay)
    ? cameraTake(page, capture, scene, !scene.device && pitch.reframe ? pitch.reframe : {width, height}) : undefined;
  const share = pitch.reframe && !scene.device ? (width / height) / (pitch.reframe.width / pitch.reframe.height) : 1;
  scene.overlay = scene.video ? takeOverlay(resolved.overlay, take, scene.autoZoom, share) : resolved.overlay;
  const incoming = index ? scene.transition : pitch.selection?.incoming;
  if (into || incoming) scene.effects = { ...scene.effects, fade: { ...scene.effects.fade as object,
    ...(incoming ? { in: 0 } : {}), ...(into ? { out: 0 } : {}) } };
  const seconds = sceneDuration(scene, natural ? length : timing.spoken, tail);
  const frames = snapFrames(durationFrames(seconds, fps), fps, clock, into, isolated ? undefined : pitch.music);
  const duration = frames / fps;
  const marks = Object.entries(trimMarks(capture, scene.trim)?.marks ?? {}).flatMap(([id, at]) => {
    const local = visibleMarkSecond(scene, at, duration);
    return local === undefined ? [] : [{ id, at: local }];
  });
  return { scene, timing, estimated, events, page, whole, cut, piece, capture, take, duration, frames, marks, transition: scene.transition };
}

export type Preview = ReturnType<typeof previewScene>;

/** A music-aligned join depends on every preceding length. Other scenes can be read in isolation. */
export function scenePreviews(pitch: Pitch, root: string, isolated: boolean, voice?: VoiceData | null) {
  const { fps } = stageFrame(pitch);
  const byIndex = new Map<number, Preview>();
  let musicChecked = false;
  return function preview(index: number): Preview {
    const known = byIndex.get(index);
    if (known) return known;
    let clock = 0;
    if (!isolated && pitch.music && pitch.scenes[index + 1]?.transition?.snap) {
      if (!pitch.music.bpm && !musicChecked) {
        musicChecked = true;
        const tempo = detectTempo(resolve(root, pitch.music.file), pitch.music.from ?? 0);
        if (tempo) pitch.music = { ...pitch.music, bpm: tempo.bpm, offset: tempo.offset };
      }
      if (pitch.music.bpm) for (let i = 0; i < index; i++) {
        const into = pitch.scenes[i + 1]!.transition;
        clock += preview(i).duration - (into ? overlapFrames(into, fps) / fps : 0);
      }
    }
    const scene = previewScene(pitch, index, root, clock, isolated, voice);
    byIndex.set(index, scene);
    return scene;
  };
}
