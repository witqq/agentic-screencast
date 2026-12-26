#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "./generate.js";
import { cinematicEvent, cinematicMeasuredTiming, planCinematicFilm, selectCinematicScenes, type CinematicFilm } from "./cinematic.js";
import { marksOf } from "./marks.js";
import { parseSource } from "./source.js";
import { buildAudioEnabled, readBuildFlag, readVoiceRetry, resolveBuildVoice } from "./build-options.js";
import { engineFor } from "./voice/index.js";
import { visibleVoiceNotice } from "./voice/notices.js";
import { narrationMode } from "./narration.js";
import { durationFrames } from "./assemble.js";
import { mediaDuration } from "./video-material.js";

export interface AnimaticWindow { from: number; to: number; role: "incoming" | "action" | "outgoing" | "scene" }

export function selectAnimaticScene(film: CinematicFilm, requested?: string): string {
  if (requested) {
    if (!film.scenes.some(scene => scene.id === requested)) throw new Error(`unknown cinematic scene: ${requested}`);
    return requested;
  }
  return (film.scenes.find(scene => scene.climax)
    ?? [...film.scenes].sort((a, b) => b.beats.length - a.beats.length)[0]
    ?? film.scenes[0])?.id ?? (() => { throw new Error("cinematic film has no scenes"); })();
}

export function animaticSceneIds(film: {scenes: {id:string}[]}, target: string): string[] {
  const index = film.scenes.findIndex(scene => scene.id === target);
  if (index < 0) throw new Error(`unknown cinematic scene: ${target}`);
  return film.scenes.slice(Math.max(0, index - 1), index + 2).map(scene => scene.id);
}

export function animaticActionAt(
  film: CinematicFilm,
  target: string,
  sceneStart: number,
  beats: BuildReport["beats"],
): number {
  const scene = planCinematicFilm(selectCinematicScenes(film, [target]), cinematicMeasuredTiming(beats)).scenes[0]!;
  // A take can have a named source event without a visible target. For a scene
  // without any cue, centre the sample on its material, away from both joins.
  const at = cinematicEvent(scene, "action")?.at ?? scene.beats.find(beat => beat.mark)?.start ?? scene.duration / 2;
  return sceneStart + at;
}

export function animaticWindows(input: {
  duration: number;
  action: number;
  fps?: number;
  incoming?: number;
  outgoing?: number;
}): AnimaticWindow[] {
  const half = input.incoming === undefined && input.outgoing === undefined ? 3
    : input.incoming === undefined || input.outgoing === undefined ? 2.25 : 1.5;
  const windows: AnimaticWindow[] = [
    ...(input.incoming !== undefined ? [{ from: Math.max(0, input.incoming - 0.75), to: Math.min(input.duration, input.incoming + 0.75), role: "incoming" as const }] : []),
    { from: Math.max(0, input.action - half), to: Math.min(input.duration, input.action + half), role: input.incoming === undefined && input.outgoing === undefined ? "scene" : "action" },
    ...(input.outgoing !== undefined ? [{ from: Math.max(0, input.outgoing - 0.75), to: Math.min(input.duration, input.outgoing + 0.75), role: "outgoing" as const }] : []),
  ];
  const distinct: AnimaticWindow[] = [];
  for (const window of windows.filter(w => w.to > w.from).sort((a, b) => a.from - b.from)) {
    if (input.fps) {
      window.from = durationFrames(window.from, input.fps) / input.fps;
      window.to = durationFrames(window.to, input.fps) / input.fps;
      if (window.to <= window.from) continue;
    }
    const last = distinct.at(-1);
    if (last && last.to >= window.from) last.to = Math.max(last.to, window.to);
    else distinct.push(window);
  }
  return distinct;
}

interface BuildReport {
  audit: { expected: { fps: number; frames: number } };
  scenes: Array<{ id: string; start: number; end: number }>;
  beats: Array<{ scene: string; measuredDuration: number }>;
  transitions?: Array<{ scene: string; at: number; duration: number }>;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const retry=readVoiceRetry(args);
  const source = readBuildFlag(args, "source") ?? args.find(value => value.endsWith(".md"));
  if (!source) throw new Error("animatic --source <film.md> [--scene id] [--narration silent|spoken]");
  const path = resolve(source);
  const src = parseSource(path);
  const film = src.cinematicFilm;
  if (!film) throw new Error("Animatic needs a motion scene.");
  const target = selectAnimaticScene(film, readBuildFlag(args, "scene"));
  const ids = animaticSceneIds(src, target);
  const narration = narrationMode(readBuildFlag(args, "narration"));
  const audio = buildAudioEnabled(narration, film.audio);
  const voice = resolveBuildVoice(narration === "spoken" ? film.voice
    : { engine: "stub", name: "nullvoice", cps: film.voice?.cps, rules: film.voice?.rules }, narration, audio);
  const prepared = generate({...src, scenes:src.scenes.filter(s => ids.includes(s.id))}, {sound:audio});
  const home = process.env.AGENTIC_SCREENCAST_HOME ?? resolve(dirname(path), ".agentic-screencast");
  const out = resolve(home, "animatic", `${target}.mp4`);
  mkdirSync(dirname(out), { recursive: true });
  const full = resolve(home, "animatic", `${target}.material.mp4`);
  const require = createRequire(import.meta.url);
  const ffmpeg = require("ffmpeg-static") as string;
  const build = spawnSync(process.execPath, [resolve(dirname(fileURLToPath(import.meta.url)), "build.js"),
    "--pitch", prepared.pitchFile, "--out", full, "--voice-json", JSON.stringify(voice),
    ...(args.includes("--allow-paid") ? ["--allow-paid"] : []),
    ...(retry ? ["--retry",retry] : []),
    ...(narration ? ["--narration", narration] : [])], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    // Keep local previews in place. Paid requests share build's cache and receipts.
    env: { ...process.env, ...(engineFor(voice).credential?{}:{AGENTIC_SCREENCAST_HOME:home}),
      AGENTIC_SCREENCAST_NO_LIVE_CAMERA: "1" },
  });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    process.stderr.write(build.stderr);
    process.exit(build.status ?? 1);
  }
  for (const line of build.stderr.split(/\r?\n/)) if (visibleVoiceNotice(line)) console.error(line);
  const report = JSON.parse(build.stdout) as BuildReport;
  const scene = report.scenes.find(item => item.id === target)!;
  const targetIndex = ids.indexOf(target);
  const centre = (id: string, cut: number): number => {
    const edge = report.transitions?.find(item => item.scene === id);
    return edge ? edge.at + edge.duration / 2 : cut;
  };
  const { fps, frames } = report.audit.expected;
  const windows = animaticWindows({
    duration: frames / fps, fps,
    action: animaticActionAt(prepared.src.cinematicFilm!, target, scene.start, report.beats),
    ...(targetIndex > 0 ? { incoming: centre(target, scene.start) } : {}),
    ...(targetIndex < ids.length - 1 ? { outgoing: centre(ids[targetIndex + 1]!, scene.end) } : {}),
  });
  const filters = windows.flatMap((window, index) => [
    `[0:v]trim=start=${window.from}:end=${window.to},setpts=PTS-STARTPTS[v${index}]`,
    ...(audio ? [`[0:a]atrim=start=${window.from}:end=${window.to},asetpts=PTS-STARTPTS[a${index}]`] : []),
  ]);
  const concat = windows.map((_, index) => `[v${index}]` + (audio ? `[a${index}]` : "")).join("");
  const converted = spawnSync(ffmpeg, ["-nostdin", "-y", "-loglevel", "error", "-i", full,
    "-filter_complex", `${filters.join(";")};${concat}concat=n=${windows.length}:v=1:a=${audio ? "1[v][a]" : "0[v]"}`,
    "-map", "[v]", ...(audio ? ["-map", "[a]", "-c:a", "aac"] : ["-an"]),
    "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-movflags", "+faststart", out], { encoding: "utf8" });
  if (converted.error) throw converted.error;
  if (converted.status !== 0) {
    process.stderr.write(converted.stderr);
    process.exit(converted.status ?? 1);
  }
  const approximate = ids.flatMap(id => {
    const raw = prepared.src.scenes.find(item => item.id === id)!;
    return raw.provider === "video" && raw.fields.file && marksOf(resolve(src.dir,raw.fields.file))?.script
      ? ["live-camera is not rebaked"] : [];
  });
  if (voice.engine === "stub" && report.beats.length) approximate.push("speech durations estimated with stub");
  console.log(JSON.stringify({ out, target, scenes: ids, windows, voice: voice.engine, audio,
    duration: mediaDuration(out),
    approximate: [...new Set(approximate)] }, null, 1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
