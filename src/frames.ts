#!/usr/bin/env node
// Кадры сценария без сборки: лист ключевых кадров и отдельные кадры по моменту.
//
// Полная сборка озвучивает каждый такт и рисует каждый кадр — минуты, а у
// платного голоса ещё и деньги. Чтобы увидеть, как лежит вёрстка, этого не
// нужно: достаточно одного кадра сцены в названный момент. Сцены с событиями
// учитывают длину уже записанных тактов recorded. Остальные такты оцениваются
// по тексту и темпу голоса, без синтеза. Видеосцена показывает кадр своего клипа.
//
// Запуск: frames.js <сценарий> [--at 0.8|80%|2.4s|b2+0.5] [--scene id] [--out sheet.png]
import { fitFilter } from "./fit.js";
import { screenOverlay } from "./frame-composition.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve, basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { renderScene, savePageFrame, DEFAULTS, type FrameSelection, type FrameObservation, type RenderScene } from "./render.js";
import { overlapFrames } from "./assemble.js";
import { CINEMATIC_EVENTS, cinematicEvent, cinematicMeasuredTiming, planCinematicFilm } from "./cinematic.js";
import { lookGraph } from "./look.js";
import { generateFrom } from "./generate.js";
import { assetsForCheck } from "./stage-assets.js";
import { stageFrame, stageScene } from "./scene-stage.js";
import { ffmpegColour } from "./theme.js";
import { subtitleMax } from "./film.js";
import { cameraPerspective, overviewWindowPose, windowPose } from "./camera.js";
import { DEVICE_CSS } from "./device.js";
import { anchorSeconds } from "./spotlight.js";
import { eventFrame, filmFrameSeek, type SpeechTiming } from "./scene-timing.js";
import { flatShare } from "./lint.js";
import { declaredMaterials, verifyDeliveryReport } from "./delivery.js";
import { stageFrames } from "./frame-output.js";
import { specOf, type Pitch, type Source } from "./source.js";
import { msg } from "./msg.js";
import { clipDevice, frozenPage, lastVideoFrame, prepareClip } from "./video-material.js";
import { frameEventTime } from "./events.js";
import type { PageEvent } from "./page.js";
import { beatsWithin } from "./mix.js";
import { planStrip, sourceAt, stripAudio, stripOptions } from "./strip.js";
import { scenePreviews, type Preview } from "./scene-preview.js";
import { frameCache } from "./strip-cache.js";
import { stripOutput, publishStrip, type StripFrame } from "./strip-sheet.js";
import { detectTempo } from "./tempo.js";

const require = createRequire(import.meta.url);
const FFMPEG = require("ffmpeg-static") as string;
const cache = resolve(process.env.AGENTIC_SCREENCAST_HOME ?? ".agentic-screencast", "cache");

const args = process.argv.slice(2);
const arg = (k: string): string | undefined => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const source = args[0];
if (!source || source.startsWith("--")) {
  console.error(msg("frames.usage"));
  process.exit(2);
}
const only = arg("scene");
const except = arg("except");
const referenceFilm = arg("timing-from");
let strip: ReturnType<typeof stripOptions>;
try { strip = stripOptions(args); }
catch (error) { console.error((error as Error).message); process.exit(2); }
if (args.includes("--timing-from") && (!referenceFilm || referenceFilm.startsWith("--"))) {
  console.error("--timing-from requires a current MP4 path.");
  process.exit(2);
}
if (only && except) {
  console.error(msg("frames.conflict"));
  process.exit(2);
}

// Ошибка сценария — словами, как у остальных команд, а не дампом стека.
let g: ReturnType<typeof generateFrom> | undefined;
let film: Source;
const inputs = new Set([resolve(source)]);
const protect = (files: { path: string }[]) => {
  for (const file of files) inputs.add(resolve(film.dir, file.path));
};
interface MeasuredFilm {
  beats: Array<{ scene: string; localStart: number; measuredDuration: number; moment?: string }>;
  marks?: Array<{ scene: string; mark: string; local: number }>;
  scenes: Array<{ id: string; start: number; frames: number; frameObservations?: FrameObservation[]; events?: PageEvent[] }>;
  audit: { expected: { fps: number } };
}
let measured: MeasuredFilm | undefined;
try {
  const selection = { onlyScene: only, exceptScene: except };
  if (referenceFilm) {
    const report = referenceFilm.replace(/\.[^./]+$/, "") + ".report.json";
    const receipt = JSON.parse(readFileSync(report, "utf8"));
    const verified = await verifyDeliveryReport(source, referenceFilm, receipt);
    const requestedLang = process.env.AGENTIC_SCREENCAST_FILM_LANG;
    const requestedFormat = process.env.AGENTIC_SCREENCAST_FILM_FORMAT;
    if ((requestedLang && requestedLang !== receipt.lang) || (requestedFormat && requestedFormat !== receipt.format)) {
      throw new Error("Requested language or format differs from the measured build.");
    }
    measured = receipt;
    film = verified.source;
    inputs.add(resolve(referenceFilm)).add(resolve(report));
    protect(receipt.sourceInputs);
    for (const scene of receipt.scenes) protect(scene.inputs ?? []);
  } else {
    g = generateFrom(resolve(source), selection);
    film = g.src;
    for (const file of g.sourceFiles) inputs.add(file);
  }
  protect(declaredMaterials(film));
  if (strip?.compare) inputs.add(resolve(strip.compare));
} catch (e) {
  const err = e as { sourceError?: boolean; code?: string; message?: string };
  if (!referenceFilm && !err.sourceError && err.code !== "ENOENT") throw e;
  console.error(msg("frames.source", { path: source, why: err.code === "ENOENT" ? msg("record.noFile") : err.message ?? "" }));
  process.exit(2);
}
const SRC = g ? dirname(g.pitchFile) : film.dir;
const pitch: Pitch = g ? JSON.parse(readFileSync(g.pitchFile, "utf8")) : { frame: film.frame, theme: film.theme, scenes: [] };
const W = Number(pitch.frame?.width ?? DEFAULTS.width), H = Number(pitch.frame?.height ?? DEFAULTS.height);
if ((only || except) && !film.scenes.some((s) => s.id === (only || except))) {
  console.error(msg("frames.noScene", { id: only || except || "", scenes: film.scenes.map((s) => s.id).join(", ") }));
  process.exit(2);
}
const atArg = (arg("at") ?? "0.8").trim();
// Момент кадра: доля сцены (0.8 или 80%), секунды (2.4s) или момент речи, как в `stills` и у
// фокуса (b2, b2+0.5, b2.end). Иное — отказ с подсказкой, а не молча чёрный кадр: `90%` прежде
// читалось как не-число и давало кадр за концом сцены.
const atBeat = /^b\d+(?:\.end)?(?:\s*[+-]\s*[\d.]+)?$/i.test(atArg);
const atShare = /^([\d.]+)%$/.exec(atArg), atSecs = /^([\d.]+)s$/i.exec(atArg);
const atEvent = CINEMATIC_EVENTS.find(name => name === atArg);
const atName = atArg.startsWith("@") && atArg.length > 1 ? atArg.slice(1) : undefined;
const atValue = atBeat || atEvent || atName ? 0 : atShare ? Number(atShare[1]) / 100 : atSecs ? Number(atSecs[1]) : Number(atArg);
if (!Number.isFinite(atValue) || atValue < 0 || (!atSecs && atValue > 1)) {
  console.error(msg("frames.badAt", { at: atArg }));
  process.exit(2);
}
const out = resolve(arg("out") ?? (strip ? "strip.png" : only ? `${only}.png` : "frames.png"));
// Лист и кадр пишутся в PNG: иначе путь без расширения доходил до снимка страницы и
// падал там стеком браузера про неизвестный тип файла.
if (!/\.png$/iu.test(out)) {
  console.error(msg("frames.badOut", { example: `${basename(out).replace(/\.[^.]*$/u, "")}.png` }));
  process.exit(2);
}
const dir = only && !strip ? dirname(out) : resolve(dirname(out), `${basename(out).replace(/\.png$/i, "")}-frames`);
mkdirSync(dir, { recursive: true });
const staged = stageFrames(out, inputs);
const shotPath = (id: string) => resolve(staged.frameDir, id + ".png");

const cinematic = pitch.cinematicFilm ?? film.cinematicFilm;
const planned = cinematic && planCinematicFilm(cinematic, measured && cinematicMeasuredTiming(measured.beats));

function previewTime(id: string, timing: SpeechTiming, duration: number, fps: number, mark?: number, events: PageEvent[] = []): number {
  const eventTime = (time: number) => eventFrame(time, timing.starts, Math.round(duration * fps), fps) / fps;
  if (atEvent || atName) {
    const plan = planned?.scenes.find(scene => scene.id === id);
    const moments = film.scenes.find(scene => scene.id === id)?.beats ?? [];
    const named = atName ? moments.flatMap((beat, i) => beat.moment === atName ? [timing.starts[i]] : []) : [];
    const event = atEvent && plan ? cinematicEvent(plan, atEvent)?.at : undefined;
    if (atName) {
      try {
        const candidate = frameEventTime(atArg, events);
        if (candidate !== undefined) named.push(candidate);
      }
      catch (error) { console.error((error as Error).message); process.exit(2); }
    }
    const time = atName ? named[0] ?? mark : event;
    if (time === undefined || named.length > 1 || (mark !== undefined && named.length && Math.abs(mark - time) > 0.001)) {
      console.error(msg("build.sceneError", { id, why: `Missing or ambiguous event: ${atArg}` }));
      process.exit(2);
    }
    return eventTime(time);
  }
  if (atBeat) return eventTime(anchorSeconds(atArg, timing.starts, duration, timing.ends));
  return atSecs ? atValue : atValue * duration;
}

// Seeking between clip frames leaves a positive first timestamp. Align that decoded frame
// with the still overlays and portrait canvas at zero, as the final builder already does.
const VIDEO_FRAME_CLOCK = "setpts=PTS-STARTPTS";

const shots: Array<{ scene: string; at: number; file: string; timing: "measured" | "estimated" | "silent";
  source?: number; sourceTimebase?: "retimed-clip"; frame?: number; focus?: StageFocusState; imageSource?: "export" }> = [];
// A flat band can be intentional. Retain the public field and report only what the sample establishes.
const empty: Array<{ scene: string; advisory: true; share: number; message: string }> = [];
const flatOf = (png: string): number => {
  const raw = execFileSync(FFMPEG, ["-nostdin", "-loglevel", "error", "-i", png, "-vf", "scale=48:64:flags=area,format=gray", "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 20 });
  return flatShare(raw, 48, 64);
};
function extractFrames(measured: MeasuredFilm, referenceFilm: string) {
  const fps = measured.audit.expected.fps;
  for (const scene of measured.scenes) {
    if ((only && scene.id !== only) || scene.id === except) continue;
    const beats = measured.beats.filter(beat => beat.scene === scene.id);
    const starts = beats.map(beat => beat.localStart), ends = beats.map(beat => beat.localStart + beat.measuredDuration);
    const mark = atName ? measured.marks?.find(row => row.scene === scene.id && row.mark === atArg) : undefined;
    const at = previewTime(scene.id, { starts, ends, spoken: ends.at(-1) ?? 0 }, scene.frames / fps, fps,
      mark?.local, scene.events);
    const frame = Math.min(scene.frames - 1, Math.max(0, Math.round(at * fps)));
    // Transitions and film-wide effects are already present on the final timeline.
    const seek = filmFrameSeek(scene.start, frame, fps);
    const file = shotPath(scene.id);
    execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(seek), "-i", referenceFilm,
      "-frames:v", "1", file]);
    const sample = Array.isArray(scene.frameObservations) ? scene.frameObservations.find(row => row.frame === frame && row.focus) : undefined;
    shots.push({ scene: scene.id, at: Number(at.toFixed(2)), file, timing: "measured", frame, imageSource: "export",
      ...(sample ? { focus: { focus: sample.focus, focusError: sample.focusError } } : {}) });
  }
}
const fps = pitch.frame?.fps ?? DEFAULTS.fps;
function stageFor(p: Preview, start: number): RenderScene {
  const { scene: s, timing, duration, events } = p;
  const captions = s.captions ?? pitch.captions;
  const captionPos = s.captionsAt ?? captions?.position;
  const music = pitch.music;
  const musicBeats = music?.bpm && !only ? beatsWithin(start, duration, music.bpm, music.offset ?? 0) : undefined;
  return { ...stageScene(s, pitch, SRC, { duration, ...timing, events }, {
    ...assetsForCheck(s, SRC, pitch, "render"), ...(captionPos ? { captionPos: captionPos === "auto" ? "bottom" : captionPos } : {}),
  }), __frames: p.frames, musicBeats, subMax: subtitleMax({ width: W, height: H }, pitch.safe,
    (s.theme ?? pitch.theme) as Record<string, string>, captions?.size ?? 1) };
}

const lastPictures = new WeakMap<Preview, number>();
function lastPicture(p: Preview) {
  const last = lastPictures.get(p) ?? lastVideoFrame(p.page, p.cut + p.piece);
  lastPictures.set(p, last);
  return last;
}

function clipSecond(p: Preview, at: number) {
  return Math.min(p.cut + sourceAt(p.scene.freezeAt ?? at, p.piece, p.scene.speed), lastPicture(p));
}

async function draw(p: Preview, stage: RenderScene, at: number, file: string, selection?: FrameSelection) {
  const { page, cut, capture, take, duration } = p;
  const s = { ...p.scene };
  const theme = stage.theme as Record<string, string>;
  let source: number | undefined;
  let sourceTimebase: "retimed-clip" | undefined;
  let observedFocus: StageFocusState | undefined;
  let renderedFrame: number | undefined;
  if (s.video && s.freezeAt !== undefined) {
    const frozenClip = selection ? page : prepareClip(page, s, cache, fps);
    sourceTimebase = s.speed?.length ? "retimed-clip" : undefined;
    source = Number((s.freezeAt + (sourceTimebase ? 0 : cut)).toFixed(2));
    const output = { ...stageFrame(pitch), at, fps };
    const frame = { ...stageFrame(pitch, s), at, fps };
    const dev = clipDevice(frozenClip, s.device, output, s.overlay);
    const temp = mkdtempSync(join(tmpdir(), "sc-frame-frozen-"));
    try {
      const frozen = await frozenPage({ ...s, ...stage }, frozenClip, selection ? clipSecond(p, at) : s.freezeAt,
        { still: join(temp, "still.png"), html: join(temp, "still.html") }, frame, s.fit, dev,
        selection ? lastPicture(p) : undefined);
      const { shots: got } = await savePageFrame(frozen, frame, output, file, selection);
      renderedFrame = got[0]!.f;
    } finally { rmSync(temp, { recursive: true, force: true }); }
  } else if (s.video) {
    const clip = selection ? page : prepareClip(page, s, cache, fps);
    const t = selection ? clipSecond(p, at) : Math.min(at, lastVideoFrame(clip));
    sourceTimebase = s.speed?.length ? "retimed-clip" : undefined;
    source = Number((t + (sourceTimebase ? 0 : cut)).toFixed(2));
    // Клип в рамке устройства — как в сборке: экран рамки на своём месте, корпус рисует слой, а
    // области камеры переведены из долей клипа в доли кадра.
    const dev = clipDevice(page, s.device, { width: W, height: H }, s.overlay);
    const reframe = pitch.reframe && !dev ? pitch.reframe : undefined;
    if (reframe) {
      const temp = mkdtempSync(join(tmpdir(), "sc-frame-video-reframe-"));
      try {
        const share = (W / H) / (reframe.width / reframe.height);
        const overview = Boolean(s.autoZoom || capture);
        const cues = s.overlay?.camera ?? [];
        const pose = overview ? overviewWindowPose(cues, at, take?.path ?? [], share, duration) : windowPose(cues, at, take?.path ?? [], share);
        const material = await renderScene({ ...s, ...stage, __overlayOnly: true, __layerPart: "scene", __videoCamera: true,
          ...(overview ? { __uiOverview: true, __cropWidth: reframe.width * share } : {}) } as RenderScene,
          { width: reframe.width, height: reframe.height, fps, at }, selection);
        const screen = await renderScene({ ...s, ...stage, overlay: screenOverlay(s.overlay),
          __overlayOnly: true, __layerPart: "screen", __videoCamera: true } as RenderScene, { width: W, height: H, fps, at }, selection);
        const under = join(temp, "material.png"), over = join(temp, "screen.png");
        writeFileSync(under, material.shots[0]!.buf); writeFileSync(over, screen.shots[0]!.buf);
        const sw = Math.max(2, Math.trunc(reframe.width * H / reframe.height * pose.z / 2) * 2);
        const sh = Math.max(2, Math.trunc(H * pose.z / 2) * 2);
        const place = (size: number, frame: number, center: number): number => size <= frame ? (frame-size)/2 : -Math.max(0,Math.min(size-frame,center*size-frame/2));
        const fill = ffmpegColour(theme["--sc-letterbox"]!);
        const fit = `${VIDEO_FRAME_CLOCK},${fitFilter(s.fit,reframe.width,reframe.height,fill)}`;
        execFileSync(FFMPEG,["-nostdin","-y","-loglevel","error","-ss",String(t),"-i",clip,"-i",under,"-i",over,
          "-filter_complex",`[0:v]${fit}[bg];[bg][1:v]overlay=0:0:format=auto,scale=${sw}:${sh}:flags=lanczos[ui];color=c=${fill}:s=${W}x${H}[canvas];[canvas][ui]overlay=${place(sw,W,pose.x)}:${place(sh,H,pose.y)}:format=auto[in];[in][2:v]overlay=0:0:format=auto[v]`,
          "-map","[v]","-frames:v","1",file]);
      } finally { rmSync(temp,{recursive:true,force:true}); }
      return { source, sourceTimebase };
    }
    const fill = ffmpegColour(theme["--sc-letterbox"]!);
    const fit = `${VIDEO_FRAME_CLOCK},` + (dev ? `scale=${dev.layout.screen.w}:${dev.layout.screen.h},pad=${W}:${H}:${dev.layout.screen.x}:${dev.layout.screen.y}:color=${fill}`
      : fitFilter(s.fit, W, H, fill));
    if (dev) s.overlay = dev.overlay;
    // Наезд над видео делает сборка фильтром кадра: превью ставит ту же камеру в её положение в
    // этот момент — предметная половина слоя едет с картинкой, экранная стоит поверх.
    const camera = s.overlay && s.overlay.camera?.length
      ? cameraPerspective(s.overlay.camera!, fps, take?.path ?? [], at) : null;
    if (s.beats.length || s.overlay || dev || p.events.some(e => e.caption)) {
      const temp = mkdtempSync(join(tmpdir(), "sc-frame-layer-"));
      try {
        const layer = async (name: string, part?: "scene" | "screen"): Promise<string> => {
          const f = resolve(temp, `${name}.png`);
          const { shots } = await renderScene({ ...s, ...stage, __overlayOnly: true, ...(dev ? { __device: { html: dev.html, css: DEVICE_CSS } } : {}),
            ...(part ? { __layerPart: part, __videoCamera: true } : {}) } as RenderScene,
            { width: W, height: H, fps, at }, selection);
          writeFileSync(f, shots[0]!.buf);
          return f;
        };
        if (camera) {
          const under = await layer("scene", "scene"), over = await layer("screen", "screen");
          execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(t), "-i", clip, "-i", under, "-i", over,
            "-filter_complex", `[0:v]${fit}[bg];[bg][1:v]overlay=0:0:format=auto,${camera}[in];[in][2:v]overlay=0:0:format=auto[v]`,
            "-map", "[v]", "-frames:v", "1", file]);
        } else {
          const overlayFile = await layer("overlay");
          execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(t), "-i", clip, "-i", overlayFile,
            "-filter_complex", `[0:v]${fit}[bg];[bg][1:v]overlay=0:0:format=auto[v]`, "-map", "[v]", "-frames:v", "1", file]);
        }
      } finally { rmSync(temp, { recursive: true, force: true }); }
    } else {
      execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(t), "-i", clip, "-frames:v", "1", "-vf", fit, file]);
    }
  } else {
    // Подпись и субтитры — как в сборке: кадр показывает, не ложится ли речь на содержимое.
    const preview = { at, fps };
    const opts = { ...stageFrame(pitch), ...preview };
    const materialFrame = { ...stageFrame(pitch, s), ...preview };
    const { shots: got, focusState, renderInputs } = await savePageFrame({ ...s, ...stage }, materialFrame, opts, file, selection);
    protect(renderInputs);
    observedFocus = focusState;
    renderedFrame = got[0]!.f;
  }
  return { ...(source !== undefined ? { source } : {}), ...(sourceTimebase ? { sourceTimebase } : {}),
    ...(renderedFrame !== undefined ? { frame: renderedFrame } : {}),
    ...(observedFocus ? { focus: observedFocus } : {}) };
}

function grade(id: string, file: string) {
  const local = pitch.scenes.find(scene => scene.id === id)?.look;
  for (const look of [local, pitch.look]) {
    if (!look) continue;
    const graph = lookGraph(look, { width: W, height: H, fps: pitch.frame?.fps ?? DEFAULTS.fps }, "[0:v]", "[v]");
    if (!graph) continue;
    const graded = `${file}.graded.png`;
    execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", file,
      "-filter_complex", graph, "-map", "[v]", "-frames:v", "1", graded]);
    renameSync(graded, file);
  }
}

async function preview() {
  if (strip && !only && pitch.music && !pitch.music.bpm) {
    const found = detectTempo(resolve(SRC, pitch.music.file), pitch.music.from ?? 0);
    if (found) pitch.music = { ...pitch.music, bpm: found.bpm, offset: found.offset };
  }
  let clock = 0;
  const project = scenePreviews(pitch, SRC, Boolean(only), film.voice);
  const scenes = pitch.scenes.map((s, i) => {
    if (!existsSync(resolve(SRC, s.page))) {
      const field = s.nativePortrait ? "pageVertical" : specOf(s, pitch.providers).fileField ?? "page";
      throw new Error(msg("frames.source", { path: args[0]!, why: msg("source.fileMissing", { field, file: s.page }) }));
    }
    const p = project(i);
    const next = pitch.scenes[i + 1]?.transition;
    const start = clock;
    clock += p.duration - (next ? overlapFrames(next, fps) / fps : 0);
    return { ...p, start };
  });
  if (!strip) {
    for (const p of scenes) {
      const s = p.scene;
      const mark = p.marks.find(m => m.id === atName)?.at;
      const at = previewTime(s.id, p.timing, p.duration, fps, mark, p.events);
      const file = shotPath(s.id);
      const details = await draw(p, stageFor(p, p.start), at, file);
      shots.push({ scene: s.id, at: Number(at.toFixed(2)), file, ...details,
        timing: p.estimated.some(Boolean) ? "estimated" : s.beats.length || p.events.some(e => e.speaker && e.levels) ? "measured" : "silent" });
    }
    return;
  }
  const audio = stripAudio(SRC);
  const plan = planStrip(scenes, pitch, SRC, strip, Boolean(only), g?.direction, audio.observe);
  await audio.measure();
  const output = stripOutput(out, staged, strip.compare);
  const browser = await chromium.launch();
  const frames: StripFrame[] = [];
  try {
    for (const [i, p] of scenes.entries()) {
      const { samples, start } = plan.scenes[i]!;
      if (!samples.length) continue;
      const s = p.scene;
      const stage = stageFor(p, start);
      const pass: FrameSelection = { browser, frames: [], outputHeight: H, inputs: [], objects: new Map() };
      const reuse = await frameCache(cache, SRC, pass, { scene: s, stage, take: p.take, frame: pitch.frame,
        reframe: pitch.reframe, look: pitch.look, bare: process.env.AGENTIC_SCREENCAST_BARE },
        stage.theme as Record<string,string>, s.video ? p.page : undefined);
      const file = (f: number) => resolve(output.frameDir, s.id + "-" + String(f).padStart(6, "0") + ".png");
      const fresh = samples.filter(f => !reuse.read(f, file(f)));
      if (s.video) {
        for (const f of fresh) await draw(p, stage, f / fps, file(f), { ...pass, frames: [f] });
      } else {
        // Bound the number of full-resolution shot buffers retained by a capture pass.
        const batch = Math.max(1, Math.floor(64_000_000 / (W * H * (pitch.frame?.scale ?? 1) ** 2)));
        for (let n = 0; n < fresh.length; n += batch)
          await savePageFrame({ ...s, ...stage }, stageFrame(pitch, s), stageFrame(pitch), file,
            { ...pass, frames: fresh.slice(n, n + batch) });
      }
      for (const f of fresh) { grade(s.id, file(f)); reuse.save(f, file(f)); }
      protect(pass.inputs);
      for (const input of reuse.inputs()) inputs.add(input);
      const drawn = new Set(fresh);
      for (const f of samples) {
        const at = f / fps;
        frames.push({ scene: s.id, frame: f, at, time: (Math.round(start * fps) + f) / fps, file: file(f),
          cached: !drawn.has(f), objects: pass.objects.get(f) ?? [],
          ...(s.video ? { source: clipSecond(p, at) } : {}) });
      }
    }
    await publishStrip(browser, pitch, plan, frames, strip, out, output, only);
  } finally { await browser.close(); }
}

try {
  if (measured && referenceFilm) extractFrames(measured, referenceFilm);
  else await preview();
  if (!strip) await finishFrames();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 2;
} finally { staged.close(); }

async function finishFrames() {
  for (const shot of shots) {
    if (!measured) grade(shot.scene, shot.file);
    const scene = film.scenes.find(item => item.id === shot.scene)!;
    const spec = specOf(scene, film.providers);
    if (spec.video || spec.trailer) continue;
    const share = flatOf(shot.file);
    if (share >= 0.3) empty.push({ scene: shot.scene, advisory: true, share: Number(share.toFixed(2)),
      message: msg("frames.empty", { percent: Math.round(share * 100), at: shot.at.toFixed(1) }) });
  }

  // Лист: кадры по сетке с подписью сцены и момента. Собирается страницей, а не
  // фильтром ffmpeg: подписи нужен шрифт, а у собранного ffmpeg его может не быть.
  let sheet: string | undefined;
  const destination = (file: string) => only ? out : resolve(dir, basename(file));
  const moves = shots.map(({ file }) => ({ source: file, target: destination(file) }));
  if (!only) {
    // Высокий кадр в ряду из шести выходил в четверть ширины листа, а лист — одной узкой полосой:
    // вертикальные кадры ложатся по четыре в ряд (по шесть, когда сцен больше восьми), рядами вниз.
    const cols = H > W ? Math.min(shots.length > 8 ? 6 : 4, Math.max(2, shots.length))
      : shots.length <= 4 ? 2 : shots.length <= 9 ? 3 : 4;
    const cellW = Math.round(1600 / cols);
    // Лист тоже в теме ролика: фон, шрифт, текст, скругление и отступы — её токены.
    const vars = Object.entries(pitch.theme ?? {}).map(([k, v]) => `${k}:${v}`).join(";");
    const html = `<!doctype html><html><head><style>:root{${vars}}</style></head><body style="margin:0;background:var(--bg);font:600 18px var(--sans);color:var(--ink)">
  <div style="display:grid;grid-template-columns:repeat(${cols},${cellW - 16}px);gap:12px;padding:var(--space-s)">${shots.map((x) =>
      `<figure style="margin:0"><img src="${encodeURIComponent(basename(x.file))}" style="width:100%;display:block;border-radius:var(--radius-sm)">`
      + `<figcaption style="padding:var(--space-xs) 0">${x.scene} · ${x.at}s${x.source !== undefined ? ` (${msg("frames.sheetClip", { at: x.source })})` : ""}${x.timing === "estimated" ? ` (${msg("frames.sheetEstimated")})` : ""}</figcaption></figure>`).join("")}</div></body></html>`;
    const tmp = resolve(staged.frameDir, "sheet.html");
    writeFileSync(tmp, html);
    const browser = await chromium.launch();
    try {
      // Высоту листа задаёт содержимое: окно в 900 точек дописывало под одним рядом пустое поле.
      const p = await browser.newPage({ viewport: { width: 1600, height: 100 } });
      await p.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
      await p.screenshot({ path: staged.temp(out), fullPage: true });
    } finally { await browser.close(); }
    sheet = out;
    moves.push({ source: tmp, target: resolve(dir, "sheet.html") }, { source: staged.temp(out), target: out });
  }
  if (!moves.length || moves.some(move => !existsSync(move.source))) throw new Error(msg("frames.noFrame"));
  staged.publish(moves);
  const frameReport = shots.map(shot => ({ ...shot, file: destination(shot.file), estimated: shot.timing === "estimated" }));
  console.log(JSON.stringify({ ...(sheet ? { sheet } : {}), frames: frameReport,
    ...(empty.length ? { empty } : {}) }, null, 1));
  for (const e of empty) console.error(msg("frames.emptyLine", { id: e.scene, message: e.message }));
}
