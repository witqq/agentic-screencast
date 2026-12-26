import { basename, resolve } from "node:path";
import { createHash } from "node:crypto";
import { fileDigest } from "./delivery.js";
import { timeline, transitionWindow } from "./assemble.js";
import type { CinematicScenePlan } from "./cinematic.js";
import { musicBeat, musicSpans, type Music, type MusicCue, type Sfx } from "./mix.js";
import type { Pitch, PitchScene, SfxCue } from "./source.js";
import type { PageEvent } from "./page.js";
import { sfxTime } from "./events.js";
import type { Preview } from "./scene-preview.js";
import { stageFrame } from "./scene-stage.js";
import { filmTimeOf, type SpeedStep } from "./speed.js";
import { mediaDuration } from "./video-material.js";
import { anchorSeconds } from "./spotlight.js";
import { msg } from "./msg.js";

export interface StripOptions {
  from: number;
  to?: number;
  every?: number;
  inspect: boolean;
  compare?: string;
  align?: "events";
}

export function stripOptions(args: string[]): StripOptions | undefined {
  if (!args.includes("--strip")) {
    const bad = args.find(arg => ["--from", "--to", "--every", "--inspect", "--compare", "--align"].includes(arg));
    if (bad) throw new Error(bad + " requires --strip");
    return;
  }
  const value = (arg: string) => {
    const i = args.indexOf(arg);
    if (i < 0) return;
    if (!args[i + 1] || args[i + 1]!.startsWith("--")) throw new Error(arg + " needs a value");
    return args[i + 1]!;
  };
  for (const arg of ["--scene", "--except", "--out"]) value(arg);
  for (const arg of ["--at", "--timing-from"]) if (args.includes(arg)) throw new Error(arg + " cannot be used with --strip");
  const seconds = (arg: string) => {
    const raw = value(arg);
    if (raw === undefined) return;
    const n = Number(raw.replace(/s$/i, ""));
    if (!/^(?:\d+\.?\d*|\.\d+)s?$/i.test(raw) || !Number.isFinite(n) || (!n && arg === "--every"))
      throw new Error(arg + " expects seconds" + (arg === "--every" ? " greater than zero" : ""));
    return n;
  };
  const from = seconds("--from") ?? 0, to = seconds("--to");
  if (to !== undefined && to <= from) throw new Error("--to must be later than --from");
  const align = value("--align"), compare = value("--compare");
  if (align !== undefined && (align !== "events" || !compare))
    throw new Error("Use --align events with --compare earlier.json.");
  return { from, to, every: seconds("--every"), inspect: args.includes("--inspect"), compare, ...(align && {align}) };
}

/** Invert the same monotonic clock that places marks. Its jumps are holds. */
export function sourceAt(time: number, duration: number, speed: SpeedStep[] = []) {
  if (!speed.length) return Math.min(time, duration);
  let low = 0, high = duration;
  while (high - low > 1e-8) {
    const mid = (low + high) / 2;
    if (filmTimeOf(speed, mid) <= time) low = mid; else high = mid;
  }
  return Math.round(low * 1e6) / 1e6;
}

type Track = "beat" | "event" | "voice" | "caption" | "sound" | "music" | "mark";
export interface StripCue {
  kind: Track;
  id: string;
  scene?: string;
  start: number;
  end: number;
  text?: string;
  speaker?: string;
  named?: boolean;
  audio?: string;
  timing: "estimated" | "measured" | "scheduled";
}

type Recording = Music & Omit<Sfx,"at">;
type ObserveRecording = (cue:StripCue, recording:Recording) => void;

/** Fingerprint the source and edit, independently of the placement. No decoding or synthesis. */
export function stripAudio(root:string) {
  const inputs = new Map<StripCue,Recording>();
  const observe:ObserveRecording = (cue,take) => inputs.set(cue,take);
  return {observe, async measure() {
    const digests = new Map<string,string>();
    for (const [cue,take] of inputs) {
      const path = resolve(root,take.file);
      if (!digests.has(path)) digests.set(path,await fileDigest(path));
      cue.audio = createHash("sha256").update(JSON.stringify([digests.get(path),take.from ?? 0,
        take.length,take.gain ?? 0,take.fadeOut ?? 0,take.fadeIn ?? 0,take.level,take.duck,take.duckAll ?? false])).digest("hex");
    }
  }};
}

function eventTracks(scene: PitchScene, event: PageEvent, offset: number, observe?: ObserveRecording): StripCue[] {
  const { id, speaker, text, caption } = event;
  const take = scene.eventCues?.find(cue => cue.id === id);
  const audio = take?.file;
  const track: StripCue = { kind: audio ? speaker ? "voice" : "sound" : "event", scene: scene.id,
    id, speaker, text, start: offset + event.start, end: offset + event.end, timing: audio ? "measured" : "scheduled" };
  if (take?.file !== undefined) {
    if (track.kind === "sound") track.named = true;
    observe?.(track, take);
  }
  return caption ? [track, { kind: "caption", scene: scene.id, id, text: caption.text, timing: "scheduled",
    start: offset + caption.start, end: offset + caption.end }] : [track];
}

/** Keep every interval in the selection clock. Only seek the frames inside the requested window. */
export function planStrip(scenes: Preview[], pitch: Pitch, root: string, options: StripOptions,
  isolated: boolean, directed: CinematicScenePlan[] = [], observe?: ObserveRecording) {
  const { fps } = stageFrame(pitch);
  const { total, starts } = timeline(scenes, fps);
  const { from, every } = options, to = Math.min(options.to ?? total, total);
  if (!(to > from)) throw new Error("Empty --strip window. Duration: " + total + "s");
  const cues: StripCue[] = [];
  const changes: MusicCue[] = [];
  const lengths = new Map<string, number>();
  function sound(cue: Omit<SfxCue,"at">, start: number, scene?: string) {
    if (!lengths.has(cue.file)) lengths.set(cue.file, mediaDuration(resolve(root, cue.file)));
    const length = Math.min(cue.length ?? Infinity, lengths.get(cue.file)! - (cue.from ?? 0));
    if (!(length > 0)) throw new Error("No sound at this offset in " + basename(cue.file));
    cues.push({ kind: "sound", id: basename(cue.file), start, end: start + length, scene, timing: "measured" });
    observe?.(cues.at(-1)!,cue);
  }
  const joins = scenes.slice(1).map(({ scene, transition }, i) => {
    const time = starts[i + 1]!;
    if (transition?.sound) sound({ file: transition.sound }, Math.max(0, time - 0.1), scene.id);
    return { from: scenes[i]!.scene.id, to: scene.id, kind: transition?.kind ?? "cut",
      ...(transition ? transitionWindow(transition, fps, time) : { at: time, end: time, duration: 0 }) };
  });
  scenes.forEach(({ scene, timing, duration, events, marks, estimated }, index) => {
    const offset = starts[index]!, id = scene.id;
    for (const [i, beat] of scene.beats.entries()) cues.push({ kind: "beat", id: beat.moment ?? "b" + (i + 1), scene: id,
      named: beat.moment !== undefined,
      start: offset + timing.starts[i]!, end: offset + timing.ends[i]!, text: beat.text, timing: estimated[i] ? "estimated" : "measured" });
    for (const event of events) cues.push(...eventTracks(scene, event, offset, observe));
    for (const mark of marks) cues.push({ kind: "mark", id: mark.id, scene: id,
      start: offset + mark.at, end: offset + mark.at, timing: "scheduled" });
    for (const e of directed.find(s => s.id === id)?.events ?? []) cues.push({ kind: "event", id: e.name, scene: id,
      start: offset + e.at, end: offset + e.at, timing: "scheduled", text: e.target });
    const base = scene.contentDuration ?? duration;
    for (const cue of scene.sfx ?? []) sound(cue, offset + sfxTime(cue.at, events, timing, base), id);
    const music = scene.music;
    if (!isolated && music) {
      const at = offset + anchorSeconds(music.at.replace(/s$/i, ""), timing.starts, base, timing.ends);
      changes.push(music.stop ? { stop: true, at, fadeOut: music.fadeOut } : { ...music, file: music.file!, stop: undefined, at });
    }
  });
  if (!isolated) {
    for (const cue of pitch.sfx ?? []) {
      if (cue.at.startsWith("m") && !pitch.music?.bpm) throw new Error(msg("build.sfxTempo", { at: cue.at }));
      sound(cue, cue.at.startsWith("m") ? musicBeat(Number(cue.at.slice(1)), pitch.music!.bpm!, pitch.music!.offset ?? 0)
        : parseFloat(cue.at));
    }
    for (const { music, start, end, fadeIn, fadeOut } of musicSpans(pitch.music, changes, total)) {
      cues.push({ kind: "music", id: basename(music.file), start, end, timing: "scheduled" });
      observe?.(cues.at(-1)!,{...music,fadeIn,fadeOut});
    }
  }
  cues.sort((a, b) => a.start - b.start);
  const selections = scenes.map(({ frames, scene, duration, estimated }, index) => {
    const start = starts[index]!, end = start + duration;
    const selected = new Set<number>();
    const first = Math.max(0, Math.ceil((from - start) * fps - 1e-8));
    const last = Math.min(frames - 1, Math.ceil((to - start) * fps - 1e-8) - 1);
    const add = (time: number) => {
      const frame = Math.ceil((time - start) * fps - 1e-8);
      if (frame >= first && frame <= last) selected.add(frame);
    };
    if (first <= last) {
      if (every) {
        const step = Math.max(every, 1 / fps);
        const begin = Math.max(0, Math.ceil((start - from) / step - 1e-8));
        for (let i = begin; from + i * step < Math.min(to, end) - 1e-10; i++) add(from + i * step);
      } else {
        selected.add(first); selected.add(last); selected.add(Math.round((first + last) / 2));
        for (const cue of cues) if ((!cue.scene || cue.scene === scene.id) && cue.kind !== "music") {
          add(cue.start);
          if (cue.kind === "beat" || cue.kind === "voice" || cue.kind === "caption") add((cue.start + cue.end) / 2);
        }
        for (const join of joins) if (join.to === scene.id || join.from === scene.id) add((join.at + join.end) / 2);
      }
    }
    return { id: scene.id, start, end, duration, estimated: estimated.some(Boolean), frames,
      samples: [...selected].sort((a, b) => a - b) };
  });
  if (!selections.some(scene => scene.samples.length)) throw new Error("No frame in --strip window at " + fps + " fps");
  return { total, from, to, every, scenes: selections, joins, cues };
}
