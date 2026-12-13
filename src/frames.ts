#!/usr/bin/env node
// Кадры сценария без сборки: лист ключевых кадров и отдельные кадры по моменту.
//
// Полная сборка озвучивает каждый такт и рисует каждый кадр — минуты, а у
// платного голоса ещё и деньги. Чтобы увидеть, как лежит вёрстка, этого не
// нужно: достаточно одного кадра сцены в названный момент. Длины тактов здесь
// ОЦЕНИВАЮТСЯ по тексту и темпу голоса (знаков в секунду), без синтеза, —
// поэтому кадр совпадает со сборкой по вёрстке, а по моменту — с точностью
// оценки. Видеосцена показывает кадр своего клипа.
//
// Запуск: frames.js <сценарий> [--at 0.8|80%|2.4s|b2+0.5] [--scene id] [--out sheet.png]
import { fitFilter, type Fit } from "./fit.js";
import { screenOverlay, takeOverlay } from "./frame-composition.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve, basename, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { renderScene, savePageFrame, DEFAULTS, type FrameObservation, type RenderScene } from "./render.js";
import { durationFrames } from "./assemble.js";
import { CINEMATIC_EVENTS, cinematicEvent, cinematicMeasuredTiming, planCinematicFilm, type CinematicFilm } from "./cinematic.js";
import { lookGraph, type Look } from "./look.js";
import { generateFrom } from "./generate.js";
import { assetsForCheck } from "./stage-assets.js";
import { stageFrame, stageScene } from "./scene-stage.js";
import { ffmpegColour } from "./theme.js";
import { subtitleMax } from "./film.js";
import { cameraPerspective, overviewWindowPose, windowPose } from "./camera.js";
import { DEVICE_CSS, type Device } from "./device.js";
import { anchorSeconds, type Spotlight } from "./spotlight.js";
import { estimatedSpeech, eventFrame, filmFrameSeek, naturalClipDuration, timedOverlay, visibleMarkSecond, type SpeechTiming } from "./scene-timing.js";
import { flatShare } from "./lint.js";
import { verifyDeliveryReport } from "./delivery.js";
import { specOf, type Source } from "./source.js";
import { msg } from "./msg.js";
import { overlayEnd, type SceneOverlay } from "./overlay.js";
import { marksOf, trimMarks, type AutoZoom } from "./marks.js";
import type { SpeedStep } from "./speed.js";
import { needsTakeGeometry, cameraTake, clipDevice, clipMarks, frozenPage, mediaDuration, prepareClip } from "./video-material.js";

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
let measured: {
  beats: Array<{ scene: string; localStart: number; measuredDuration: number; moment?: string }>;
  marks?: Array<{ scene: string; mark: string; local: number }>;
  scenes: Array<{ id: string; start: number; frames: number; frameObservations?: FrameObservation[] }>;
  audit: { expected: { fps: number } };
} | undefined;
try {
  const selection = { onlyScene: only, exceptScene: except };
  if (referenceFilm) {
    const receipt = JSON.parse(readFileSync(referenceFilm.replace(/\.[^./]+$/, "") + ".report.json", "utf8"));
    const verified = await verifyDeliveryReport(source, referenceFilm, receipt);
    const requestedLang = process.env.AGENTIC_SCREENCAST_FILM_LANG;
    const requestedFormat = process.env.AGENTIC_SCREENCAST_FILM_FORMAT;
    if ((requestedLang && requestedLang !== receipt.lang) || (requestedFormat && requestedFormat !== receipt.format)) {
      throw new Error("Requested language or format differs from the measured build.");
    }
    measured = receipt;
    film = verified.source;
  } else {
    g = generateFrom(resolve(source), selection);
    film = g.src;
  }
} catch (e) {
  const err = e as { sourceError?: boolean; code?: string; message?: string };
  if (!referenceFilm && !err.sourceError && err.code !== "ENOENT") throw e;
  console.error(msg("frames.source", { path: source, why: err.code === "ENOENT" ? msg("record.noFile") : err.message ?? "" }));
  process.exit(2);
}
const SRC = g ? dirname(g.pitchFile) : film.dir;
const pitch = (g ? JSON.parse(readFileSync(g.pitchFile, "utf8")) : { frame: film.frame, theme: film.theme, scenes: [] }) as {
  scenes: Array<RenderScene & { id: string; provider: string; kind: string; beats: Array<{ text: string; moment?: string; speech?: string; focus?: import("./source.js").BeatFocus }>; video?: boolean; tail?: number;
    freezeAt?: number; freezeMark?: string; trim?: { from: number; to?: number }; speed?: SpeedStep[]; device?: Device; fit?: Fit;
    cinematic?: number; captions?: import("./source.js").Captions; look?: Look;
    captionsAt?: "bottom" | "top" | "middle" | "auto"; nativePortrait?: true; autoZoom?: AutoZoom; spotlight?: Spotlight[]; chapter?: string }>;
  frame?: { width?: number; height?: number; fps?: number; scale?: number }; reframe?: { width: number; height: number }; theme?: Record<string, string>; tail?: number;
  safe?: { top: number; bottom: number; left: number; right: number };
  emoji?: { dir: string }; dir?: string;
  captions?: import("./source.js").Captions;
  cinematicFilm?: CinematicFilm;
  look?: Look;
  previewCps?: number;
  providers?: Record<string, string>;
};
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
const out = resolve(arg("out") ?? (only ? `${only}.png` : "frames.png"));
// Лист и кадр пишутся в PNG: иначе путь без расширения доходил до снимка страницы и
// падал там стеком браузера про неизвестный тип файла.
if (!/\.png$/iu.test(out)) {
  console.error(msg("frames.badOut", { example: `${basename(out).replace(/\.[^.]*$/u, "")}.png` }));
  process.exit(2);
}
const dir = only ? dirname(out) : resolve(dirname(out), `${basename(out).replace(/\.png$/, "")}-frames`);
mkdirSync(dir, { recursive: true });

const cinematic = pitch.cinematicFilm ?? film.cinematicFilm;
const planned = cinematic && planCinematicFilm(cinematic, measured && cinematicMeasuredTiming(measured.beats));

function previewTime(id: string, timing: SpeechTiming, duration: number, fps: number, mark?: number): number {
  const eventTime = (time: number) => eventFrame(time, timing.starts, Math.round(duration * fps), fps) / fps;
  if (atEvent || atName) {
    const plan = planned?.scenes.find(scene => scene.id === id);
    const moments = film.scenes.find(scene => scene.id === id)?.beats ?? [];
    const named = atName ? moments.flatMap((beat, i) => beat.moment === atName ? [timing.starts[i]] : []) : [];
    const event = atEvent && plan ? cinematicEvent(plan, atEvent)?.at : undefined;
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
if (measured && referenceFilm) {
  const fps = measured.audit.expected.fps;
  for (const scene of measured.scenes) {
    if ((only && scene.id !== only) || scene.id === except) continue;
    const beats = measured.beats.filter(beat => beat.scene === scene.id);
    const starts = beats.map(beat => beat.localStart), ends = beats.map(beat => beat.localStart + beat.measuredDuration);
    const mark = atName ? measured.marks?.find(row => row.scene === scene.id && row.mark === atArg) : undefined;
    const at = previewTime(scene.id, { starts, ends, spoken: ends.at(-1) ?? 0 }, scene.frames / fps, fps,
      mark?.local);
    const frame = Math.min(scene.frames - 1, Math.max(0, Math.round(at * fps)));
    // Transitions and film-wide effects are already present on the final timeline.
    const seek = filmFrameSeek(scene.start, frame, fps);
    const file = only ? out : resolve(dir, `${scene.id}.png`);
    execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(seek), "-i", referenceFilm,
      "-frames:v", "1", file]);
    const sample = Array.isArray(scene.frameObservations) ? scene.frameObservations.find(row => row.frame === frame && row.focus) : undefined;
    shots.push({ scene: scene.id, at: Number(at.toFixed(2)), file, timing: "measured", frame, imageSource: "export",
      ...(sample ? { focus: { focus: sample.focus, focusError: sample.focusError } } : {}) });
  }
}
for (const s of pitch.scenes) {
  if (only && s.id !== only) continue;
  // Оценка тактов: текст (или его произносимый вариант) на темп голоса.
  const timeline = estimatedSpeech(s.beats, Number(s.speechAt ?? 0), pitch.previewCps ?? cinematic?.voice?.cps);
  const { starts, spoken } = timeline;
  const timing = s.beats.length ? "estimated" : "silent";
  const page = resolve(SRC, String(s.page));
  if (!existsSync(page)) {
    const field = s.nativePortrait ? "pageVertical" : specOf(s, pitch.providers).fileField ?? "page";
    console.error(msg("frames.source", { path: args[0]!, why: msg("source.fileMissing", { field, file: s.page }) }));
    process.exit(2);
  }
  // Видеосцена играет кусок клипа (from/to): и длина, и кадр — из куска, а секунды сцены и
  // freezeAt считаются от его начала, как в сборке.
  const whole = s.video ? mediaDuration(page) : 0;
  const cut = s.trim?.from ?? 0;
  const naturalDuration = naturalClipDuration(s, () => whole);
  let duration = Math.max(Number(s.duration ?? 0), spoken + Number(s.tail ?? pitch.tail ?? 0.4),
    naturalDuration);
  try {
    const { overlay, speed, freezeAt } = timedOverlay({ ...s, overlay: s.overlay as SceneOverlay | undefined }, timeline, naturalDuration);
    if (freezeAt !== undefined) s.freezeAt = freezeAt;
    s.overlay = overlay;
    s.speed = speed;
  } catch (e) {
    console.error(msg("build.sceneError", { id: s.id, why: (e as Error).message }));
    process.exit(2);
  }
  const extra = s.cinematic !== undefined ? cinematic?.scenes[s.cinematic]?.material.marks : undefined;
  const capture = s.video ? clipMarks(marksOf(page),extra) : undefined;
  const take = capture && needsTakeGeometry(s.autoZoom,s.overlay as SceneOverlay | undefined)
    ? cameraTake(page,capture,s,!s.device && pitch.reframe ? pitch.reframe : {width:W,height:H}) : undefined;
  if (s.video && s.autoZoom) s.overlay = takeOverlay(s.overlay as SceneOverlay | undefined, take, s.autoZoom,
    pitch.reframe && !s.device ? (W / H) / (pitch.reframe.width / pitch.reframe.height) : 1);
  const fps = pitch.frame?.fps ?? DEFAULTS.fps;
  const frameCount = durationFrames(s.cinematic !== undefined ? s.duration
    : Math.max(duration, s.overlay ? overlayEnd(s.overlay as SceneOverlay) + 0.25 : 0), fps);
  duration = frameCount / fps;
  const mark = atName ? trimMarks(capture,s.trim)?.marks[atName] : undefined;
  const at = previewTime(s.id, timeline, duration, fps, mark !== undefined ? visibleMarkSecond(s, mark, duration) : undefined);
  const file = only ? out : resolve(dir, `${s.id}.png`);
  let source: number | undefined;
  let sourceTimebase: "retimed-clip" | undefined;
  let observedFocus: StageFocusState | undefined;
  let renderedFrame: number | undefined;
  const theme = (s.theme ?? pitch.theme) as Record<string, string>;
  const captions = s.captions ?? pitch.captions;
  const captionPos = s.captionsAt ?? captions?.position;
  const stage = { ...stageScene(s, pitch, SRC, { duration, starts, spoken }, {
    ...assetsForCheck(s, SRC, pitch, "render"), ...(captionPos ? { captionPos: captionPos === "auto" ? "bottom" : captionPos } : {}),
  }), __frames: frameCount, subMax: subtitleMax({ width: W, height: H }, pitch.safe, theme, captions?.size ?? 1) };
  if (s.video && s.freezeAt !== undefined) {
    const frozenClip = prepareClip(page, s, cache, fps);
    if (s.freezeAt >= (frozenClip === page ? whole : mediaDuration(frozenClip))) {
      console.error(msg("build.freezePast", { id: s.id }));
      process.exit(2);
    }
    sourceTimebase = s.speed?.length ? "retimed-clip" : undefined;
    source = Number((s.freezeAt + (sourceTimebase ? 0 : cut)).toFixed(2));
    const output = { ...stageFrame(pitch), at, fps };
    const frame = { ...stageFrame(pitch, s), at, fps };
    const dev = clipDevice(frozenClip, s.device, output, s.overlay as SceneOverlay | undefined);
    const temp = mkdtempSync(join(tmpdir(), "sc-frame-frozen-"));
    try {
      const frozen = await frozenPage({ ...s, ...stage }, frozenClip, s.freezeAt,
        { still: join(temp, "still.png"), html: join(temp, "still.html") }, frame, s.fit, dev);
      const { shots: got } = await savePageFrame(frozen, frame, output, file);
      renderedFrame = got[0]!.f;
    } finally { rmSync(temp, { recursive: true, force: true }); }
  } else if (s.video) {
    const clip = prepareClip(page, s, cache, fps);
    const t = Math.min(at, Math.max(0, (clip === page ? whole : mediaDuration(clip)) - 1 / fps));
    sourceTimebase = s.speed?.length ? "retimed-clip" : undefined;
    source = Number((t + (sourceTimebase ? 0 : cut)).toFixed(2));
    // Клип в рамке устройства — как в сборке: экран рамки на своём месте, корпус рисует слой, а
    // области камеры переведены из долей клипа в доли кадра.
    const dev = clipDevice(page, s.device, { width: W, height: H }, s.overlay as SceneOverlay | undefined);
    const reframe = pitch.reframe && !dev ? pitch.reframe : undefined;
    if (reframe) {
      const temp = mkdtempSync(join(tmpdir(), "sc-frame-video-reframe-"));
      try {
        const share = (W / H) / (reframe.width / reframe.height);
        const overview = Boolean(s.autoZoom || capture);
        const cues = (s.overlay as SceneOverlay | undefined)?.camera ?? [];
        const pose = overview ? overviewWindowPose(cues, at, take?.path ?? [], share, duration) : windowPose(cues, at, take?.path ?? [], share);
        const material = await renderScene({ ...s, ...stage, __overlayOnly: true, __layerPart: "scene", __videoCamera: true,
          ...(overview ? { __uiOverview: true, __cropWidth: reframe.width * share } : {}) } as RenderScene,
          { width: reframe.width, height: reframe.height, fps, at });
        const screen = await renderScene({ ...s, ...stage, overlay: screenOverlay(s.overlay as SceneOverlay | undefined),
          __overlayOnly: true, __layerPart: "screen", __videoCamera: true } as RenderScene, { width: W, height: H, fps, at });
        const under = join(temp, "material.png"), over = join(temp, "screen.png");
        writeFileSync(under, material.shots[0]!.buf); writeFileSync(over, screen.shots[0]!.buf);
        const sw = Math.max(2, Math.trunc(reframe.width * H / reframe.height * pose.z / 2) * 2);
        const sh = Math.max(2, Math.trunc(H * pose.z / 2) * 2);
        const place = (size: number, frame: number, center: number): number => size <= frame ? (frame-size)/2 : -Math.max(0,Math.min(size-frame,center*size-frame/2));
        const fill = ffmpegColour(theme["--sc-letterbox"]!);
        const fit = `${VIDEO_FRAME_CLOCK},${fitFilter(s.fit as Fit | undefined,reframe.width,reframe.height,fill)}`;
        execFileSync(FFMPEG,["-nostdin","-y","-loglevel","error","-ss",String(t),"-i",clip,"-i",under,"-i",over,
          "-filter_complex",`[0:v]${fit}[bg];[bg][1:v]overlay=0:0:format=auto,scale=${sw}:${sh}:flags=lanczos[ui];color=c=${fill}:s=${W}x${H}[canvas];[canvas][ui]overlay=${place(sw,W,pose.x)}:${place(sh,H,pose.y)}:format=auto[in];[in][2:v]overlay=0:0:format=auto[v]`,
          "-map","[v]","-frames:v","1",file]);
      } finally { rmSync(temp,{recursive:true,force:true}); }
      shots.push({scene:s.id,at:Number(at.toFixed(2)),file,timing,source,sourceTimebase});
      continue;
    }
    const fill = ffmpegColour(theme["--sc-letterbox"]!);
    const fit = `${VIDEO_FRAME_CLOCK},` + (dev ? `scale=${dev.layout.screen.w}:${dev.layout.screen.h},pad=${W}:${H}:${dev.layout.screen.x}:${dev.layout.screen.y}:color=${fill}`
      : fitFilter(s.fit as Fit | undefined, W, H, fill));
    if (dev) s.overlay = dev.overlay;
    // Наезд над видео делает сборка фильтром кадра: превью ставит ту же камеру в её положение в
    // этот момент — предметная половина слоя едет с картинкой, экранная стоит поверх.
    const camera = s.overlay && (s.overlay as SceneOverlay).camera?.length
      ? cameraPerspective((s.overlay as SceneOverlay).camera!, fps, take?.path ?? [], at) : null;
    if (s.beats.length || s.overlay || dev) {
      const temp = mkdtempSync(join(tmpdir(), "sc-frame-layer-"));
      try {
        const layer = async (name: string, part?: "scene" | "screen"): Promise<string> => {
          const f = resolve(temp, `${name}.png`);
          const { shots } = await renderScene({ ...s, ...stage, __overlayOnly: true, ...(dev ? { __device: { html: dev.html, css: DEVICE_CSS } } : {}),
            ...(part ? { __layerPart: part, __videoCamera: true } : {}) } as RenderScene,
            { width: W, height: H, fps, at });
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
    const { shots: got, focusState } = await savePageFrame({ ...s, ...stage }, materialFrame, opts, file);
    observedFocus = focusState;
    renderedFrame = got[0]!.f;
  }
  shots.push({ scene: s.id, at: Number(at.toFixed(2)), file, timing,
    ...(source !== undefined ? { source } : {}), ...(sourceTimebase ? { sourceTimebase } : {}),
    ...(renderedFrame !== undefined ? { frame: renderedFrame } : {}),
    ...(observedFocus ? { focus: observedFocus } : {}) });
}
for (const shot of shots) {
  if (!measured) {
    const local = pitch.scenes.find(scene => scene.id === shot.scene)?.look;
    for (const look of [local, pitch.look]) {
      if (!look) continue;
      const graph = lookGraph(look, { width: W, height: H, fps: pitch.frame?.fps ?? DEFAULTS.fps }, "[0:v]", "[v]");
      if (!graph) continue;
      const graded = `${shot.file}.graded.png`;
      execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", shot.file,
        "-filter_complex", graph, "-map", "[v]", "-frames:v", "1", graded]);
      renameSync(graded, shot.file);
    }
  }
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
    `<figure style="margin:0"><img src="file://${x.file}" style="width:100%;display:block;border-radius:var(--radius-sm)">`
    + `<figcaption style="padding:var(--space-xs) 0">${x.scene} · ${x.at}s${x.source !== undefined ? ` (${msg("frames.sheetClip", { at: x.source })})` : ""}${x.timing === "estimated" ? ` (${msg("frames.sheetEstimated")})` : ""}</figcaption></figure>`).join("")}</div></body></html>`;
  const tmp = resolve(dir, "sheet.html");
  writeFileSync(tmp, html);
  const browser = await chromium.launch();
  try {
    // Высоту листа задаёт содержимое: окно в 900 точек дописывало под одним рядом пустое поле.
    const p = await browser.newPage({ viewport: { width: 1600, height: 100 } });
    await p.goto(`file://${tmp}`, { waitUntil: "load" });
    await p.screenshot({ path: out, fullPage: true });
  } finally { await browser.close(); }
  sheet = out;
}
if (!existsSync(out)) throw new Error(msg("frames.noFrame"));
const frameReport = shots.map(shot => ({ ...shot, estimated: shot.timing === "estimated" }));
console.log(JSON.stringify({ ...(sheet ? { sheet } : {}), frames: frameReport,
  ...(empty.length ? { empty } : {}) }, null, 1));
for (const e of empty) console.error(msg("frames.emptyLine", { id: e.scene, message: e.message }));
