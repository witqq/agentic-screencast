import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileDigest, verifyDeliveryReport } from "./delivery.js";
import { exportSignals, type Span } from "./export-signals.js";
import { narrationFindings, type measureNarration } from "./narration.js";
import type { FrameObservation } from "./render.js";
import type { MixReport } from "./mix.js";
import type { EncodedAudioLevel } from "./encoded-audio.js";
import type { FilmAudit } from "./film-audit.js";
import { specOf, toPitch } from "./source.js";
import { transitionWindow } from "./assemble.js";

type Sample = FrameObservation & { filmTime: number };
type Scene = Span & { id: string; frames: number; frameObservations?: Sample[]; observationStage?: string };
type Beat = { scene: string; index: number; start: number; spoken: number; text: string; speech?: string;
  narration?: ReturnType<typeof measureNarration> };
interface Report {
  audit: FilmAudit; scenes: Scene[]; beats: Beat[]; narration?: string;
  audio?: MixReport & { encoded?: EncodedAudioLevel };
}
type Entry = { at: number; until?: number; channel: string; text: string };
const seconds = (n: number) => Number(n.toFixed(3));
const clean = (s: string) => s.replace(/[\p{Cc}\s]+/gu, " ").trim();

export async function reviewFilm(args: string[], defaultSource: string) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    source: { type: "string" }, film: { type: "string" }, scene: { type: "string" },
    around: { type: "string" }, json: { type: "boolean" }, audience: { type: "boolean" },
  } });
  if (!values.film || positionals.length > (values.source === undefined ? 1 : 0) ||
    (values.scene !== undefined && values.around !== undefined))
    throw new Error("Use review --source story.md --film film.mp4 [--scene id | --around id] [--audience] [--json]");
  const path = resolve(values.source ?? positionals[0] ?? defaultSource);
  const film = resolve(values.film);
  const report: Report = JSON.parse(await readFile(film.replace(/\.[^./]+$/u, "") + ".report.json", "utf8"));
  const { source, receipt } = await verifyDeliveryReport(path, film, report);
  const { scenes, beats, audio, audit } = report;
  const target = values.around ?? values.scene;
  const index = target === undefined ? 0 : scenes.findIndex(s => s.id === target);
  if (index < 0) throw new Error("Unknown scene: " + target);
  const first = Math.max(0, index - (values.around ? 1 : 0));
  const last = target === undefined ? scenes.length - 1 : Math.min(scenes.length - 1, index + (values.around ? 1 : 0));
  const from = scenes[first].start, to = scenes[last].end;
  const hasAudio = audit.measured.audioStreams === 1;
  const { events, levels, changes } = await exportSignals(film, scenes, hasAudio);
  if (receipt.outputMd5 !== await fileDigest(film, "md5")) throw new Error("Export changed during review.");
  const audience = values.audience === true;
  const entries: Entry[] = [];
  function add(at: number, channel: string, text: string, until?: number) {
    if (at >= to || (until === undefined ? at < from : until <= from)) return;
    entries.push({ at: seconds(Math.max(at, from)), channel, text: clean(text),
      ...(until !== undefined ? { until: seconds(Math.min(until, to)) } : {}) });
  }
  const fps = audit.expected.fps;
  const byScene = new Map<string, Beat[]>();
  for (const beat of beats) {
    if (!byScene.has(beat.scene)) byScene.set(beat.scene, []);
    byScene.get(beat.scene)!.push(beat);
  }
  const pitch = toPitch(source);
  for (let i = first; i <= last; i++) {
    const scene = scenes[i], raw = source.scenes[i];
    const { start, end, id } = scene;
    const transition = pitch.scenes[i].transition;
    if (!audience) {
      const part = raw.fields.part;
      add(start, "scene", [id, raw.kind || raw.provider, part].filter(Boolean).join(" · "), end);
      if (i && transition && transition.duration > 0) {
        const window = transitionWindow(transition, fps, start);
        add(window.at, "edit", transition.kind, window.end);
      } else if (i) add(start, "edit", transition?.kind ?? "scene boundary");
      const fields = specOf(raw, source.providers ?? {}).shown ?? [];
      const material = fields.map(key => raw.fields[key]).filter(Boolean).join(" / ");
      if (material) add(start, "source", material.slice(0, 400));
      const level = levels[i];
      if (level) add(level.at - 0.4, "mix", "loudest 400 ms · " + level.momentaryLUFS + " LUFS", level.at);
    }
    const change = changes[i];
    if (change && !audience) {
      const percent = (n: number) => Math.round(n * 100) + "%";
      add(change.at - 0.25, "picture", "largest sampled change " + percent(change.fraction)
        + " · centre x " + percent(change.x) + ", y " + percent(change.y), change.at);
    }
    let previous = "", lastCaption = "", lastObject = "";
    for (const sample of scene.frameObservations ?? []) {
      if (!Number.isInteger(sample.frame) || sample.frame < 0 || sample.frame >= scene.frames) continue;
      const at = (Math.round(start * fps) + sample.frame) / fps;
      const text = clean(sample.layoutText ?? "");
      const caption = clean(sample.captionText ?? "");
      if (caption !== lastCaption) {
        if (caption && caption !== text) add(at, "caption", caption);
        else if (!caption) add(at, "caption", "[no caption sampled]");
        lastCaption = caption;
      }
      if (!audience) {
        const objects = (sample.focusedObjects ?? []).map(o =>
          (o.focused ? "focus " : "") + (o.id || o.text) + " at " + Math.round(o.x) + "," + Math.round(o.y)).join(" / ");
        if (objects && objects !== lastObject) add(at, "layout objects", objects);
        lastObject = objects;
      }
      if (text !== previous) {
        if (text) add(at, audience ? "screen" : scene.observationStage === "screen-overlay-before-encoding" ? "overlay" : "layout", text);
        else if (previous) add(at, "gap", "[no text sampled]");
        previous = text;
      }
    }
    if (!scene.frameObservations?.some(f => f.layoutText || f.captionText))
      add(start, "gap", "No sampled screen text. Image content unknown.");
    for (const b of byScene.get(id) ?? []) {
      const until = b.start + b.spoken;
      const verified = report.narration === "spoken" && !narrationFindings({ narration: report.narration,
        audit, beats: [b] }, "spoken").length;
      if (verified) {
        add(b.start, "voice script", b.speech ?? b.text, until);
        if (!audience) add(b.narration!.at, "voice match", b.narration!.levelDb.toFixed(1) + " dB", b.narration!.at + b.narration!.seconds);
      } else if (!audience) add(b.start, "script only", b.speech ?? b.text, until);
      else if (hasAudio) add(b.start, "gap", "No confirmed words.", until);
      const focus = raw.beats[b.index]?.focus;
      if (!audience && focus) add(b.start, "focus", [focus.target, focus.expression, ...focus.alsoVisible ?? []].filter(Boolean).join(" / "), until);
    }
  }
  if (!audience && hasAudio) {
    const music = audio?.music;
    const spans = music?.spans ?? (music ? [{ file: music.file, start: 0, end: scenes.at(-1)!.end }] : []);
    for (const span of spans) add(span.start, "music cue", basename(span.file), span.end);
    for (const cue of audio?.sfx ?? []) add(cue.at, "sound cue", basename(cue.file));
  }
  for (const e of events) {
    if (audience && e.kind !== "quiet") continue;
    if (e.kind === "change") add(e.start, "picture", "abrupt change");
    else add(e.start, e.kind === "quiet" ? "mix" : "picture", e.kind, e.end);
  }
  entries.sort((a, b) => a.at - b.at);
  const scope = audience
    ? "Sampled screen text and voice script only. " + (hasAudio ? "Words are not transcribed." : "No audio stream.")
    : [
    "Film seconds. Layout and overlay are sampled before encoding. Occlusion, legibility and unlabelled action are unknown.",
    "Picture changes and stills are measured on reduced frames.",
    hasAudio ? "Voice script follows a recording with a matching audio sample. No transcription or pronunciation check. Quiet refers to the whole mix."
      : "No audio stream.",
    "Source and script only describe intent. Edits and cues come from the build. Measurements do not judge meaning.",
  ].join(" ");
  const encoded = audio?.encoded;
  const summary = { from, to, scope, ...(!audience ? { outputMd5: receipt.outputMd5,
    format: [audit.measured.video!.width, audit.measured.video!.height, fps],
    ...(hasAudio && encoded ? { integratedLUFS: encoded.integrated, peakDBTP: encoded.truePeak } : {}) } : {}), entries };
  if (values.json) return JSON.stringify(summary);
  const clock = (at: number) => {
    const ticks = Math.round(at * 100);
    return Math.floor(ticks / 6000) + ":" + ((ticks % 6000) / 100).toFixed(2).padStart(5, "0");
  };
  const header = [clock(from) + "–" + clock(to), summary.format?.join("×"), summary.outputMd5,
    summary.integratedLUFS != null ? summary.integratedLUFS + " LUFS" : "", summary.peakDBTP != null ? summary.peakDBTP + " dBTP" : ""];
  return [header.filter(Boolean).join(" · "), scope, ...entries.map(e =>
    clock(e.at) + (e.until === undefined ? "" : "–" + clock(e.until)) + " " + e.channel + " | " + e.text)].join("\n");
}
