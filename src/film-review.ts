import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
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
import { readingTime } from "./reading-time.js";
import { cinematicMeasuredTiming, planCinematicFilm } from "./cinematic.js";
import { naturalClipDuration, tailForTransition, timedOverlay } from "./scene-timing.js";
import { mediaDuration } from "./video-material.js";
import { durationOf } from "./voice/audio.js";
import type { PitchScene } from "./source.js";
import { anchorSeconds } from "./spotlight.js";
import { resolveEvents, type eventReceipt } from "./events.js";

type Sample = FrameObservation & { filmTime: number };
type Scene = Span & { id: string; frames: number; frameObservations?: Sample[]; observationStage?: string; contentDuration?: number;
  events?: ReturnType<typeof eventReceipt>;
  camera?: {at: number; area?: number[]}[] };
type Beat = { scene: string; index: number; start: number; localStart: number; measuredDuration: number;
  spoken: number; text: string; speech?: string;
  narration?: ReturnType<typeof measureNarration> };
export interface Report {
  result?: {status:string; accepted?:string[]};
  audit: FilmAudit; scenes: Scene[]; beats: Beat[]; narration?: string;
  marks?: { scene: string; mark: string; film: number }[];
  hits?: Partial<Record<"flash" | "shake" | "rgb", number[]>>;
  audio?: MixReport & { encoded?: EncodedAudioLevel };
}
type Entry = { at: number; until?: number; channel: string; text: string };
const seconds = (n: number) => Number(n.toFixed(3));
const clean = (s: string) => s.replace(/[\p{Cc}\s]+/gu, " ").trim();

/** Resolve the same speech and clip anchors as the renderer, without opening the scene. */
function plannedMoves(dir: string, scene: PitchScene, beats: Beat[], shot: Scene, fps: number, tail: number) {
  const starts = beats.map(b => b.localStart);
  const ends = beats.map(b => b.localStart + b.measuredDuration);
  const timing = { starts, ends, spoken: ends.at(-1) ?? 0 };
  const events = resolveEvents(scene, timing, dir);
  const duration = scene.overlayRaw || scene.spotlight?.length
    ? naturalClipDuration(scene, () => (events.length ? mediaDuration : durationOf)(resolve(dir, scene.page))) : 0;
  const { overlay, contentDuration } = timedOverlay(scene, timing, duration, undefined, { events, tail, fps });
  const base = shot.contentDuration ?? contentDuration ?? (shot.end - shot.start);
  const moves: Entry[] = [];
  const cue = (at: number, text: string) => {
    if (at >= 0 && shot.start + at < shot.end)
      moves.push({ at: shot.start + at, channel: "planned", text });
  };
  if (scene.target && scene.target !== "body") cue(0, "target " + scene.target);
  const spot = scene.effects.spot as { hidden?: boolean; from?: string | number } | undefined;
  if (spot?.hidden) cue(0, "spot off");
  else if (spot?.from !== undefined && !overlay?.camera?.length && !shot.camera?.length)
    cue(anchorSeconds(String(spot.from), starts, base, ends), "spot on");
  for (const focus of scene.focus ?? []) {
    cue(anchorSeconds(focus.at, starts, base, ends), "focus " + focus.sel);
  }
  for (const c of shot.camera ?? overlay?.camera ?? []) {
    const target = ("target" in c && c.target) || c.area?.join(",") || "frame";
    cue(c.at, "camera " + target);
  }
  for (const a of overlay?.actions ?? []) cue(a.at, [a.kind, a.target, a.class].filter(Boolean).join(" "));
  for (const p of overlay?.pointer ?? []) {
    if (p.click || p.drag) cue(p.at, p.drag ? "drag " + p.drag : "click " + p.x + "," + p.y);
  }
  for (const group of ["titles", "cards", "lower", "callouts", "marks", "glints", "loupe", "pings", "stickers", "bursts", "toasts", "boops", "torch", "thinking"] as const) {
    for (const item of overlay?.[group] ?? []) {
      const label = "title" in item ? item.title : "text" in item ? item.text : undefined;
      const where = "target" in item ? item.target : "area" in item ? item.area : "point" in item ? item.point : undefined;
      cue(item.at, [group, "kind" in item && item.kind, where, label?.slice(0, 100)].filter(Boolean).join(" "));
    }
  }
  return moves;
}

type Verified = Awaited<ReturnType<typeof verifyDeliveryReport>>;
type Signals = Awaited<ReturnType<typeof exportSignals>>;
const digest = (v:unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** Cache reduced measurements only. The caller first validates the export
 * and its inputs. Changing the sampler or the scene boundaries invalidates them. */
export async function measureFilm(film:string, report:Report, proof:Verified, home:string) {
  const hasAudio = report.audit.measured.audioStreams === 1;
  const spans = report.scenes.map(({start,end}) => ({start,end}));
  const version = digest(await readFile(new URL("./export-signals.js",import.meta.url),"utf8"));
  const key = digest([version,proof.receipt.outputMd5,spans,hasAudio]);
  const dir = resolve(home,"measurements");
  const file = resolve(dir,key + ".json");
  try {
    const saved = JSON.parse(await readFile(file,"utf8"));
    if (saved.hash === digest([key,saved.signals])) return saved.signals as Signals;
  } catch (e) {
    if (!(e instanceof SyntaxError) && (e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const signals = await exportSignals(film,spans,hasAudio);
  if (proof.receipt.outputMd5 !== await fileDigest(film,"md5")) throw new Error("Export changed during review.");
  await mkdir(dir,{recursive:true});
  const tmp = file + "." + randomUUID();
  await writeFile(tmp,JSON.stringify({hash:digest([key,signals]),signals}),{flag:"wx",mode:0o600});
  await rename(tmp,file);
  return signals;
}

export async function reviewFilm(args: string[], defaultSource: string) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    source: { type: "string" }, film: { type: "string" }, scene: { type: "string" },
    around: { type: "string" }, json: { type: "boolean" }, audience: { type: "boolean" },
  } });
  if ((values.film && positionals.length > (values.source ? 0 : 1)) || (!values.film && positionals.length !== 1)
    || (values.scene !== undefined && values.around !== undefined))
    throw new Error("Use review film.mp4 [--source story.md] [--scene id | --around id] [--audience] [--json]");
  const path = resolve(values.source ?? (values.film ? positionals[0] : undefined) ?? defaultSource);
  const film = resolve(values.film ?? positionals[0]!);
  const report: Report = JSON.parse(await readFile(film.replace(/\.[^./]+$/u, "") + ".report.json", "utf8"));
  const verified = await verifyDeliveryReport(path, film, report);
  const signals = await measureFilm(film,report,verified,process.env.AGENTIC_SCREENCAST_HOME ?? ".agentic-screencast");
  return filmReading(report,verified,signals,values);
}

export function filmReading(report:Report, {source,receipt}:Verified, signals:Signals,
  values:{scene?:string;around?:string;audience?:boolean;json?:boolean} = {}) {
  const { scenes, beats, audio, audit } = report;
  const target = values.around ?? values.scene;
  const index = target === undefined ? 0 : scenes.findIndex(s => s.id === target);
  if (index < 0) throw new Error("Unknown scene: " + target + ". Available: " + scenes.map(s=>s.id).join(", "));
  const first = Math.max(0, index - (values.around ? 1 : 0));
  const last = target === undefined ? scenes.length - 1 : Math.min(scenes.length - 1, index + (values.around ? 1 : 0));
  const from = scenes[first].start, to = scenes[last].end;
  const hasAudio = audit.measured.audioStreams === 1;
  const { events, levels, changes } = signals;
  const audience = values.audience === true;
  const entries: Entry[] = [];
  function add(at: number, channel: string, text: string, until?: number) {
    // A take owns its closing mark. Other events at the right edge belong to the next window.
    if (at > to || (at === to && channel !== "take mark") || (until === undefined ? at < from : until <= from)) return;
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
  const direction = !audience && pitch.cinematicFilm
    ? planCinematicFilm(pitch.cinematicFilm, cinematicMeasuredTiming(beats)) : undefined;
  for (let i = first; i <= last; i++) {
    const scene = scenes[i], raw = source.scenes[i];
    const { start, end, id } = scene;
    const transition = pitch.scenes[i].transition;
    if (!audience) {
      const part = raw.fields.part;
      const directed = direction?.scenes.find(d => d.id === id);
      if (directed) {
        const cues = new Set<string>();
        for (const event of directed.events) {
          if (event.name === "outro") continue;
          const text = (event.motion ?? event.name) + " " + event.target;
          const key = event.at + "/" + text;
          if (!cues.has(key)) add(start + event.at, "planned", text);
          cues.add(key);
        }
      } else {
        const tail = tailForTransition(pitch.scenes[i].tail ?? pitch.tail, pitch.scenes[i+1]?.transition);
        for (const move of plannedMoves(source.dir, pitch.scenes[i], byScene.get(id) ?? [], scene, fps, tail))
          add(move.at, move.channel, move.text);
      }
      const pageCues = scene.frameObservations?.[0]?.pageCues;
      if (raw.provider === "slides" && raw.fields.at && !pageCues?.length)
        add(start, "gap", "No resolved slide cues recorded for " + raw.fields.at);
      for (const c of pageCues ?? []) {
        if (c.at >= 0 && start + c.at < end) add(start + c.at, "planned", "cue " + c.target);
      }
      if (raw.provider === "report") {
        const cues = scene.frameObservations?.[0]?.reportCues;
        if (!cues) add(start, "gap", "No Report action bindings recorded.");
        for (const c of cues ?? []) {
          if (c.at >= 0 && start + c.at < end) add(start + c.at, "planned", [c.composition, c.action, c.target].join(" "));
        }
      }
      for (const mark of report.marks ?? []) {
        if (mark.scene === id) add(mark.film, "take mark", mark.mark);
      }
      add(start, "scene", [id, raw.kind || raw.provider, part].filter(Boolean).join(" · "), end);
      for (const event of scene.events ?? []) {
        const origin = Math.round(start * fps) / fps;
        add(origin + event.start, "planned " + event.kind, [event.id, event.speaker, event.text].filter(Boolean).join(" · "), origin + event.end);
        if (event.caption) add(origin + event.caption.start, "caption cue", event.caption.text, origin + event.caption.end);
      }
      // Retain both neighbours even when the reader selected a single scene of a complete export.
      const beatsHere = byScene.get(id) ?? [];
      const reading = readingTime(scene, beatsHere.map(b => ({
        start: b.localStart, end: b.localStart + b.measuredDuration,
      })), fps, i ? transition : undefined, pitch.scenes[i + 1]?.transition);
      if (reading.status === "known") {
        const origin = Math.round(start * fps) / fps;
        const span = seconds(reading.end - reading.start);
        const note = reading.clipped.length ? " · outside window: " + reading.clipped.join(", ") : "";
        if (!span) add(start, "reading", id + " · no time outside transitions" + note);
        else {
          add(origin + reading.start, "reading", id + " · " + span + " s outside transitions"
            + (beatsHere.length ? "" : " · no scheduled beats") + note, origin + reading.end);
          if (beatsHere.length) for (const gap of reading.gaps)
            add(origin + gap.start, "beat gap", id + " · no scheduled beat", origin + gap.end);
        }
      }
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
    let previous = "", lastCaption = "", lastPhase = "", lastObject = "", lastIsland = "", islandGap = false;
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
        const phase=sample.direction;
        if(phase && phase.id!==lastPhase){
          add(at,"phase",phase.id+" · source "+phase.source.toFixed(3)+"s"+
            (phase.focus?" · focus "+phase.focus:"")+(phase.link?" · "+phase.link.join(" → "):"")+
            (phase.takes?" · takes "+phase.takes.join(", "):"")+
            (phase.listings?.length?" · code "+phase.listings.join(", "):""));
          lastPhase=phase.id;
        }
        const objects = (sample.focusedObjects ?? []).map(o =>
          (o.focused ? "focus " : "") + (o.id || o.text) + " at " + Math.round(o.x) + "," + Math.round(o.y)).join(" / ");
        if (objects && objects !== lastObject) add(at, "layout objects", objects);
        lastObject = objects;
      }
      if (text !== previous) {
        if (text) add(at, audience ? "screen" : scene.observationStage === "screen-overlay-before-encoding" ? "overlay" : "layout", text);
        else if (previous && !lastIsland && !sample.islandText && !sample.islandGap) add(at, "gap", "[no text sampled]");
        previous = text;
      }
      const island = clean(sample.islandText ?? "");
      if (island && island !== lastIsland) add(at, audience ? "screen" : "model", island);
      if (sample.islandGap && !islandGap) add(at, "gap", "[no text sampled inside a visible model]");
      else if (lastIsland && !island) add(at, "gap", "[model text no longer sampled]");
      islandGap = !!sample.islandGap;
      lastIsland = island;
    }
    if (!scene.frameObservations?.some(f => f.layoutText || f.captionText || f.islandText || f.islandGap))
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
      const { moment, focus } = raw.beats[b.index];
      if (!audience && moment) add(b.start, "planned moment", moment, until);
      if (!audience && focus) add(b.start, "focus", [focus.target, focus.expression, ...focus.alsoVisible ?? []].filter(Boolean).join(" / "), until);
    }
  }
  if (!audience) {
    for (const kind of ["flash", "shake", "rgb"] as const)
      for (const at of report.hits?.[kind] ?? []) add(at, "planned", kind);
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
    "Reading windows exclude transitions. Beat gaps do not imply silence, visibility or understanding.",
    "Picture changes and stills are measured on reduced frames.",
    hasAudio ? "Voice script follows a recording with a matching audio sample. No transcription or pronunciation check. Quiet refers to the whole mix."
      : "No audio stream.",
    "Source, planned and script only describe intent. Edits and cues come from the build. Measurements do not judge meaning.",
  ].join(" ");
  const encoded = audio?.encoded;
  const summary = { from, to, scope, ...(!audience ? { decision:report.result, outputMd5: receipt.outputMd5,
    format: [audit.measured.video!.width, audit.measured.video!.height, fps],
    ...(hasAudio && encoded ? { integratedLUFS: encoded.integrated, peakDBTP: encoded.truePeak } : {}) } : {}), entries };
  if (values.json) return JSON.stringify(summary);
  const clock = (at: number) => {
    const ticks = Math.round(at * 100);
    return Math.floor(ticks / 6000) + ":" + ((ticks % 6000) / 100).toFixed(2).padStart(5, "0");
  };
  const header = [audience ? "" : report.result?.status, clock(from) + "–" + clock(to), summary.format?.join("×"), summary.outputMd5,
    summary.integratedLUFS != null ? summary.integratedLUFS + " LUFS" : "", summary.peakDBTP != null ? summary.peakDBTP + " dBTP" : ""];
  return [header.filter(Boolean).join(" · "), scope, ...entries.map(e =>
    clock(e.at) + (e.until === undefined ? "" : "–" + clock(e.until)) + " " + e.channel + " | " + e.text)].join("\n");
}
