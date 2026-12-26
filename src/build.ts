#!/usr/bin/env node
// Сборщик: сценарий → озвучка → сегменты (с кэшем) → склейка.
// Внутренний вызов: build.js --pitch <план> --out video.mp4 [--voice-json '{…}']
import { FLASH_DEFAULT, RGB_DEFAULT, SHAKE_DEFAULT, hitsFilter, type FilmHit, type Hit } from "./effects.js";
import { fitFilter, type Fit } from "./fit.js";
import { screenOverlay, takeOverlay } from "./frame-composition.js";
import { renderScene, savePageFrame, projectedMaterial, projectRect, encode, DEFAULTS, ENCODE } from "./render.js";
import { selfHash } from "./self-hash.js";
import { stageOutput } from "./output-set.js";
import { finishFilm, grouped } from "./film-result.js";
import { synthesizeOnce, voiceBatch, voiceJobs } from "./voice/request.js";
import { providerKey } from "./voice/credentials.js";
import { isBuiltin } from "./voice/builtin.js";
import { engineFor, fingerprint, voiceCacheKeys } from "./voice/index.js";
import { takeWarning, warningLine } from "./voice/notices.js";
import type { VoiceData } from "./source.js";
import type { FrameObservation, PixelProbe, RenderOpts, RenderScene } from "./render.js";
import { createHash, randomUUID } from "node:crypto";
import { cpus, totalmem } from "node:os";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import {
  createReadStream, linkSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync, renameSync,
} from "node:fs";
import { dirname, resolve, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { msg, useLang } from "./msg.js";
import { parseOverlay, type SceneOverlay } from "./overlay.js";
import { eventReceipt, resolveEvents, sfxTime, type SceneEvent } from "./events.js";
import type { PageEvent } from "./page.js";
import { filmTimeOf, requireClipTime, type SpeedStep } from "./speed.js";
import { cameraPerspective, perspectivePose, fitScale, overviewWindowExpressions, overviewWindowPose, windowFilter, windowNeedsZoom, windowPose, windowYFilter, windowZoomFilter } from "./camera.js";
import { detectTempo } from "./tempo.js";
import { loupeLayout, loupeVisible, withLoupes, type LoupeAt } from "./loupe.js";
import { assetsForScene } from "./stage-assets.js";
import { chaptersOf, filmPass, subtitleMax, writeChapters, writeSrt, type FilmScene } from "./film.js";
import { layerSafe } from "./part-label.js";
import type { Captions, Pip, Progress, SceneMusic, SfxCue } from "./source.js";
import { assembleVideo, muxVideo, durationFrames, overlapFrames, timeline, transitionFrames } from "./assemble.js";
import { beatsWithin, mixFilm, musicBeat, type Music, type MusicCue, type Sfx } from "./mix.js";
import { ensureEncodedPeak, EncodedPeakError } from "./encoded-audio.js";
import { auditFilm } from "./film-audit.js";
import { reusableSegment, saveSegmentReceipt, type RenderInput } from "./render-inputs.js";
import { AIMED, MASK, MORPH, isJoint, type MorphInput, type Transition } from "./transition.js";
import { anchorSeconds, type Spotlight } from "./spotlight.js";
import { stillName, stillSteps, stillTime, type Still } from "./stills.js";
import { autoBand, bandShare } from "./capband.js";
import { liveCamera } from "./live-camera.js";
import { marksOf, trimMarks, type AutoZoom, type Trim } from "./marks.js";
import { DEVICE_CSS, type Device } from "./device.js";
import type { Look } from "./look.js";
import type { Safe } from "./format.js";
import { ffmpegColour, resolveTheme } from "./theme.js";
import { finding, type Finding } from "./rules.js";
import { flatShare } from "./lint.js";
import { specOf } from "./source.js";
import { topAtoms } from "./web.js";
import { cinematicStills, planCinematicFilm, selectCinematicScenes } from "./cinematic.js";
import { cinematicOverlay, compileCinematicScene, compileCinematicTransition } from "./cinematic-compiler.js";
import { sceneForSegmentKey } from "./segment-key.js";

/** Порог читаемости текста в кадре — доля короткой стороны: 48 точек на кадре 1080 (docs/vertical-video.md). */
// Порог читаемости цели фокуса — доля короткой стороны кадра. Ленту смотрят с телефона: 48 точек на
// 1080. Широкий кадр смотрят на экране, и ему хватает порога основного текста слайда: 28 на 1080.
const LEGIBLE_SHARE = 48 / 1080, LEGIBLE_SHARE_WIDE = 28 / 1080;
// Нижняя граница читаемого второстепенного текста в вертикальном кадре (docs/vertical-video.md,
// «Text»): 36 точек на 1080. Мельче неё сборка называет строки встроенного слайда.
const SMALL_SHARE = 36 / 1080;
const require = createRequire(import.meta.url);
import { measureNarration, narrationMode } from "./narration.js";
import { directionFailures } from "./direction-check.js";
import { editEdges, measuredDirection, focusFailure, inspectMeasuredFocus, preflightScenes, type FocusCheck, type MeasuredFocusCheck } from "./focus-check.js";
import { appliedFocusFailure } from "./frame-observation.js";
import { beatFrameRange, beatSampleFrames, estimatedSpeech, eventFrame, filmFrameSeek, naturalClipDuration, tailForTransition, timedOverlay, visibleMarkSecond, type SpeechTiming } from "./scene-timing.js";
import { sceneDuration, snapFrames, stageFrame, stageScene } from "./scene-stage.js";
import { needsTakeGeometry, cameraTake, clipDevice, clipMarks, frozenPage, mediaDuration as dur, prepareClip } from "./video-material.js";
import { buildAudioEnabled, buildLanguage, prepareBuildSpeech, readBuildFlag, readVoiceOverride, readVoiceRetry, resolveBuildVoice, selectBuildScenes, unsupportedVoiceOption } from "./build-options.js";
const FFMPEG = require("ffmpeg-static");
/**
 * `ffmpeg` без блокировки: сцены собираются по нескольку сразу, и синхронный вызов остановил бы
 * цикл событий — браузеры соседних сцен стояли бы, а их ожидания истекали бы по таймеру.
 */
const ffAsync = promisify(execFile);
const ff = (args: string[]): Promise<unknown> => ffAsync(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 });
const HERE = dirname(fileURLToPath(import.meta.url));
// Тяжёлое живёт там, куда укажет окружение: без этого прогон в изоляции
// обслуживается чужим кэшем и чужим окружением.
// Каталог данных (кэш, окружение синтеза, вывод) задаётся окружением.
// Умолчание — рядом с источником, а не в чужом проекте: продукт не должен
// знать, что где-то выше по дереву лежит каталог конкретной работы.
const TMP = resolve(process.env.AGENTIC_SCREENCAST_HOME ?? resolve(process.cwd(), ".agentic-screencast"));
const CACHE = `${TMP}/cache`;
// Рабочие файлы склейки этого процесса (`<имя>-<pid>.<расширение>`, недописанные сегменты) — не кэш:
// уходят при выходе, чтобы не копиться от сборки к сборке.
process.on("exit", () => {
  try {
    for (const f of readdirSync(CACHE)) if (f.includes(`-${process.pid}.`) || f.includes(`.${process.pid}.part.`)) rmSync(`${CACHE}/${f}`, { force: true });
  } catch { /* кэша ещё нет */ }
});


/**
 * Чем озвучена реплика — по ответу движка, сохранённому рядом с записью.
 * Неизвестно, если файла ответа нет: звук положили в кэш руками, и врать
 * про его происхождение хуже, чем сказать, что оно неизвестно.
 */
function voiceMetadata(wav: string): { engine?: string; warning?: unknown } {
  const side = `${wav}.json`;
  if (!existsSync(side)) return {};
  try {
    const { engine, warning } = JSON.parse(readFileSync(side, "utf8"));
    return { engine: typeof engine === "string" ? engine : undefined, warning };
  } catch {
    return {};
  }
}

function voicedBy(wav: string): string {
  return voiceMetadata(wav).engine ?? msg("build.unknownVoice");
}

/** Значение флага командной строки; `d` — умолчание. */
function arg(k: string): string | undefined;
function arg(k: string, d: string): string;
function arg(k: string, d?: string): string | undefined {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
}

/** Такт речи так, как его видит сборка. */
type Rect = { left: number; top: number; width: number; height: number };

interface BuiltBeat {
  moment?: string;
  focus?: import("./source.js").BeatFocus;
  text: string;
  speech?: string;
  /** строка, отданная движку */
  __speech?: string;
  /** длина звука такта */
  __spoken?: number;
  /** файл звука в кэше */
  __wav?: string;
  __key?: string;
}

/** Сцена сборки вместе с тем, что сборщик о ней вычислил по ходу. */
interface BuiltScene {
  id: string;
  page: string;
  target?: string;
  provider?: string;
  nativePortrait?: true;
  caption: string;
  beats: BuiltBeat[];
  eventCues?: SceneEvent[];
  events?: PageEvent[];
  contentDuration?: number;
  tail?: number;
  duration: number;
  effects?: Record<string, unknown>;
  __frames?: number;
  freezeAt?: number;
  freezeMark?: string;
  fit?: Fit;
  /** кусок дубля: секунды исходного клипа */
  trim?: Trim;
  speed?: SpeedStep[];
  overlay?: SceneOverlay;
  video?: boolean;
  overlayRaw?: import("./source.js").PitchScene["overlayRaw"];
  chapter?: string;
  transition?: Transition;
  sfx?: SfxCue[];
  music?: SceneMusic;
  speechAt?: number;
  captionsAt?: "bottom" | "top" | "middle" | "auto";
  captions?: Captions;
  look?: Look;
  flash?: Hit[];
  shake?: Hit[];
  rgb?: Hit[];
  spotlight?: Spotlight[];
  /** контрольные кадры сцены */
  stills?: Still[];
  autoZoom?: AutoZoom;
  device?: Device;
  cinematic?: number;
  /** начала тактов в секундах от начала сцены */
  __starts?: number[];
  __spoken?: number;
  __seg?: string;
  __wav?: string;
  __key?: string;
  /** начало сцены во времени ролика */
  __at?: number;
  /** куда пришлись фокусы внимания, секунды сцены */
  __spotlights?: Array<{ at: number; hold: number }>;
  /** сколько кликов дали наезды */
  __autoZoom?: number;
  /** чем рисуется сцена-страница: нужно переходу общим элементом, чтобы снять её кадр без предмета */
  __render?: RenderScene;
  /** слой видеосцены без клипа: по нему сборка читает надписи кадра для сверки заметок */
  __layer?: RenderScene;
  [key: string]: unknown;
}

const md5 = (b: string | Buffer): string => createHash("md5").update(b).digest("hex");
const md5file = (p: string): string => md5(readFileSync(p));
/** Хеш всех файлов каталога — для подложек с их стилями и шрифтами. */
function md5tree(p: string): string {
  // Отсутствие подложки — ошибка сборки, а не пустой хеш: иначе сцена
  // с опечаткой в пути молча попадёт в кэш и никогда не пересоберётся.
  if (!existsSync(p)) throw new Error(msg("build.noPage", { path: p }));
  if (statSync(p).isFile()) return /\.html?$/i.test(p) ? md5page(p) : md5file(p);
  return md5(readdirSync(p).sort().map((f) => f + md5tree(join(p, f))).join("|"));
}

/**
 * Хеш страницы вместе с тем, что она подгружает по относительным путям: картинки, стили, скрипты,
 * вложенные страницы и `url()` в стилях. Без этого смена картинки рядом со страницей не меняла
 * ключ, и сцена приходила из кэша со старой картинкой. Весь каталог страницы не хешируется: рядом
 * со страницей часто лежат сценарий, готовый ролик и кэш, и сцена не попадала бы в кэш никогда.
 */
function md5page(p: string, seen = new Set<string>(), root = dirname(p)): string {
  seen.add(p);
  const body = readFileSync(p);
  if (!/\.(html?|css)$/i.test(p)) return md5(body);
  const refs = new Set<string>();
  for (const m of body.toString("utf8").matchAll(/(?:\b(?:src|href|poster|data)\s*=\s*["']|url\(\s*["']?|@import\s+["'])([^"')\s?#]+)/gi)) {
    const ref = m[1]!;
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(ref)) continue;
    refs.add(resolve(dirname(p), decodeURIComponent(ref)));
  }
  // Путь в ключе — от каталога страницы: перенос проекта целиком кэш не сбрасывает. Каталог
  // страница не грузит, и он не хешируется.
  const parts = [...refs].sort().map((f) => {
    const name = relative(root, f);
    if (seen.has(f)) return name;
    if (!existsSync(f)) return `${name}:missing`;
    return statSync(f).isFile() ? `${name}:${md5page(f, seen, root)}` : name;
  });
  return md5([md5(body), ...parts].join("|"));
}

// Версии внешних исполнителей: они тоже влияют на байты.
const ver = (bin: string, a: string[] = ["-version"]): string =>
  execFileSync(bin, a, { encoding: "utf8" }).split("\n")[0];
const BROWSER_VER = execFileSync("node", ["-e",
  "import('playwright').then(p=>process.stdout.write(p.chromium.executablePath()))"],
  { encoding: "utf8", cwd: HERE });
// Хеш собственных исходников: без него исправление дефекта в ядре
// не пересобирает ничего, и сборка отдаёт старые сегменты из кэша.
// Считается ОБХОДОМ каталога, а не списком: новый файл инструмента
// (например слой слайдов) обязан менять ключ сам по себе.
const SELF = selfHash();

function keyOf(
  scene: Record<string, unknown>,
  voice: VoiceData,
  opts: RenderOpts,
  SRC: string,
): string {
  return md5(JSON.stringify({
    scene, voice,
    render: { ...opts, gop: opts.fps * 2, audio: { rate: 48000, channels: 1 } },
    page: md5tree(resolve(SRC, String(scene.page))),
    self: SELF, ffmpeg: ver(FFMPEG), browser: BROWSER_VER,
  }));
}

/**
 * Замеряем отклонение яркости и цветности по декодированным пикселям. Два разных цвета
 * могут иметь равную яркость. Один пиксель по краям сохраняет контур одноцветного предмета,
 * даже когда камера задана точно по его границам.
 */
function areaContrast(image: string, area: [number, number, number, number], fit?: string): number {
  const [x, y, width, height] = area;
  const crop = `crop='min(iw,max(1,round(iw*${width}))+2)':'min(ih,max(1,round(ih*${height}))+2)':iw*${x}-1:ih*${y}-1:exact=1`;
  const pixels = execFileSync(FFMPEG, ["-nostdin", "-v", "error", "-i", image,
    "-vf", [fit, "format=yuv444p", crop].filter(Boolean).join(","), "-frames:v", "1",
    "-f", "rawvideo", "-"], { maxBuffer: 256 * 1024 * 1024 });
  const size = pixels.length / 3;
  if (!Number.isInteger(size) || !size) throw new Error(`Camera area [${area}] could not be measured in ${image}`);
  let contrast = 0;
  for (let start = 0; start < pixels.length; start += size) {
    let sum = 0, squares = 0;
    for (let i = start; i < start + size; i++) {
      const value = pixels[i]!;
      sum += value;
      squares += value * value;
    }
    contrast = Math.max(contrast, Math.sqrt(Math.max(0, squares / size - (sum / size) ** 2)));
  }
  return contrast;
}

/** Ниже этого разнообразия подсвеченная область считается пустой: в ней нечего показывать. */
const EMPTY_AREA_CONTRAST = 8;


/**
 * Сколько сцен рисуется одновременно. Каждая сцена рисуется своим браузером от первого кадра до
 * последнего, как при одной; одновременно идут разные сцены. Под общей нагрузкой растеризатор
 * Chromium изредка округляет точку иначе (замер: PSNR не ниже 56 дБ против сборки по одной),
 * поэтому побайтовая пересборка — с `AGENTIC_SCREENCAST_JOBS=1`. Умолчание — треть ядер, не больше
 * четырёх: замер на 14 ядрах — 4 сцены уже загружают машину на 85–88 %, 6 и 8 не быстрее.
 */
/** Байт на точку снимка PNG в памяти: замер 24 кадров ролика-обзора 1920×1080 — в среднем 0,21, до 0,41. */
const PNG_BYTES_PER_PIXEL = 0.3;

function sceneJobs(): number {
  const raw = process.env.AGENTIC_SCREENCAST_JOBS;
  if (raw !== undefined && raw !== "") {
    const named = Number(raw);
    if (!Number.isInteger(named) || named < 1) throw new Error(msg("build.jobs", { raw }));
    return Math.min(named, 16);
  }
  return Math.max(1, Math.min(4, Math.floor(cpus().length / 3)));
}

async function main() {
  const pitchPath = readBuildFlag(process.argv, "pitch");
  if (!pitchPath) throw new Error(msg("build.optionValue", { name: "pitch" }));
  const PITCH_FILE = resolve(pitchPath);
  // Подложки адресуются относительно ФАЙЛА-ИСТОЧНИКА, а не каталога
  // инструмента: иначе опубликованный продукт годен только из одного
  // места на диске.
  const SRC = dirname(PITCH_FILE);
  const pitch = JSON.parse(readFileSync(PITCH_FILE, "utf8")) as {
    scenes: BuiltScene[]; tail?: number;
    selection?: {incoming?:Transition;outgoing?:Transition};
    authoredParts?: string[];
    frame?: Partial<RenderOpts>; encode?: Partial<typeof ENCODE>; theme?: Record<string, string>;
    pronounce?: unknown; lang?: string; dir?: string; format?: string;
    captions?: Captions; pip?: Pip; progress?: Progress; emoji?: { dir: string };
    music?: Music; sfx?: SfxCue[]; loudness?: number; audio?: boolean; motionBlur?: { samples: number; shutter: number };
    look?: Look;
    safe?: Safe;
    reframe?: { width: number; height: number };
    lookNote?: string;
    cinematicFilm?: import("./cinematic.js").CinematicFilm;
  };
  const filmLang = buildLanguage(pitch.lang);
  useLang(filmLang);
  let only: string | undefined;
  let narration: ReturnType<typeof narrationMode>;
  let voice: VoiceData;
  let taken: readonly BuiltScene[];
  let preparedSpeech: ReturnType<typeof prepareBuildSpeech>;
  try {
    only = readBuildFlag(process.argv, "only");
    narration = narrationMode(readBuildFlag(process.argv, "narration"));
    const invalidVoice = unsupportedVoiceOption(process.argv);
    if (invalidVoice) throw new Error(invalidVoice);
    voice = resolveBuildVoice(readVoiceOverride(readBuildFlag(process.argv, "voice-json")), narration, pitch.audio);
    taken = selectBuildScenes(pitch.scenes, only, narration);
    preparedSpeech = prepareBuildSpeech(taken, voice, pitch.pronounce, pitch.dir ?? SRC, narration);
    pitch.audio = buildAudioEnabled(narration, pitch.audio);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 2;
    return;
  }

  // У ролика без темы применяется neutral. Проверяем полноту темы до начала рендера.
  pitch.theme = resolveTheme(pitch.theme);
  const focusBindings = new Map<string, FocusCheck[]>();
  const measuredFocus: MeasuredFocusCheck[] = [];
  const directed = new Set<string>();
  const phases:Record<string,Awaited<ReturnType<typeof measuredDirection>>> = Object.create(null);
  const layout: string[] = [];
  const preparedClips = new Map<string,string>();
  const editKey = (scene:BuiltScene) => JSON.stringify([scene.page,scene.trim,scene.speed]);
  const parallelism = sceneJobs();
  const retry=readVoiceRetry(process.argv);
  const voiceWidth=voiceJobs(voice.engine,retry);
  // Include earlier animatics beside the source unless the caller chose a separate home.
  const voiceCaches=new Set([CACHE]);
  if(process.env.AGENTIC_SCREENCAST_HOME===undefined)
    voiceCaches.add(resolve(SRC,".agentic-screencast","cache"));
  // Pitch is a local edit. A shifted copy can be the only evidence that
  // synthesis was paid for, even when this build selects a different pitch.
  let shiftedKeys:Set<string>|undefined;
  function hasShiftedCopy(key:string) {
    if(!shiftedKeys){
      shiftedKeys=new Set();
      for(const dir of voiceCaches){
        if(!existsSync(dir))continue;
        for(const file of readdirSync(dir)){
          const match=/^([a-f0-9]{32})\.pitch[-+\d.e]+\.wav(?:\.json)?$/.exec(file);
          if(match)shiftedKeys.add(match[1]!);
        }
      }
    }
    return shiftedKeys.has(key);
  }
  const prediction = process.argv.includes("--preflight");
  const keysOnly = process.argv.includes("--keys-only");
  // One early probe per line used by events. Validation and playback must
  // look up the same take, even when the fingerprint is an empty string.
  const externalFingerprints=isBuiltin(voice.engine!)?undefined:new Map<string,string>();
  async function previewScenes() {
    const known=new Map<string,number>();
    const engine=engineFor(voice);
    // Forecasts never call the voice program. A build can already measure
    // a cached or local take before checking speech-dependent events.
    if(!prediction){
      for(const scene of taken){
        if(externalFingerprints&&!scene.eventCues?.length)continue;
        if(!scene.spotlight?.length&&!scene.overlayRaw&&!scene.eventCues?.length&&scene.provider!=="page")continue;
        for(const beat of scene.beats){
          const speech=preparedSpeech.get(beat)!;
          if(known.has(speech))continue;
          const request=await voiceRequest(speech,true);
          const shifted=request.pitch?pitchFile(request.key,request.pitch):undefined;
          const path=shifted&&existsSync(shifted)?shifted:existsSync(request.wav)?request.wav:engine.recording?.(speech,voice);
          if(path)known.set(speech,dur(path));
        }
      }
    }
    // Per-build speech can differ from the reusable plan. Keep its visible words intact.
    return taken.map(scene => ({...scene, beats:scene.beats.map(beat =>{
      const speech=preparedSpeech.get(beat)!;
      return {...beat,speech,knownDuration:known.get(speech)};
    })}));
  }
  const preview = !keysOnly || taken.some(s => s.eventCues?.length) ? await previewScenes() : [];
  function place(scene: BuiltScene, timing: SpeechTiming, events: PageEvent[], checking = false) {
    const material = scene.overlayRaw || scene.spotlight?.length || events.length
      ? naturalClipDuration(scene, () => dur(resolve(SRC, scene.page))) : 0;
    const tail = tailForTransition(scene.tail ?? pitch.tail, editEdges(pitch.scenes, scene, pitch.selection).outgoing);
    const resolved = timedOverlay(scene, timing, material, checking && !prediction ? scene.beats : undefined,
      { events, tail, fps:pitch.frame?.fps ?? DEFAULTS.fps });
    return { ...resolved, tail };
  }
  // Key-only builds bypass the page and video checks below.
  for (const scene of preview) {
    if (!scene.eventCues?.length || !keysOnly) continue;
    const speech = estimatedSpeech(scene.beats, scene.speechAt, Number(voice.cps));
    place(scene, speech, resolveEvents(scene, speech, SRC), true);
  }
  if (!keysOnly) {
    const report = await preflightScenes(preview, {...pitch, previewCps:Number(voice.cps)}, SRC, {
      inspectTiming: prediction,
      codeStyle: process.argv.includes("--code-style"),
    });
    const { failures } = report;
    for(const id of Object.keys(report.directions))directed.add(id);
    layout.push(...report.layout);
    // Only speech-driven edits need to wait for the measured timeline.
    for (const scene of preview) {
      if (!scene.video) continue;
      const path = resolve(SRC,scene.page);
      try {
        if (!existsSync(path)) throw new Error(msg("build.noPage",{path}));
        const speech=estimatedSpeech(scene.beats,scene.speechAt,Number(voice.cps));
        const timing = place(scene, speech, resolveEvents(scene, speech, SRC), true);
        // Validate the trim even when playback still depends on speech.
        const pending=timing.variableSpeed||(scene.cinematic!==undefined&&scene.freezeAt===undefined);
        const edit={...scene,speed:pending?undefined:timing.speed};
        const clip = prepareClip(path,edit,CACHE,pitch.frame?.fps ?? DEFAULTS.fps);
        const stop = timing.freezeAt;
        const duration = dur(clip);
        if (!(duration > 0)) throw new Error("Missing video duration");
        if(pending){
          if(timing.requiredClipTime!==undefined)requireClipTime(timing.requiredClipTime,duration);
          if(scene.freezeMark&&scene.freezeAt!==undefined&&scene.freezeAt>=duration)
            throw new Error(msg("build.freezePast",{id:scene.id}));
          continue;
        }
        if (stop !== undefined && stop >= duration) throw new Error(msg("build.freezePast",{id:scene.id}));
        preparedClips.set(editKey(edit),clip);
      } catch (error) {
        const reason = (error as Error).message.split("\n")[0]!;
        const prefix = msg("build.sceneError",{id:scene.id,why:""});
        failures.push(msg("build.failed",{said:reason.startsWith(prefix) ? reason : prefix + reason}));
      }
    }
    if (failures.length) {
      if (process.argv.includes("--result") || process.argv.includes("--summary")) console.log(JSON.stringify({ status:"blocked", phase: "preflight", ...report }));
      for (const failure of failures) console.error(failure);
      process.exitCode = 2;
      return;
    }
    if (prediction) {
      console.log(JSON.stringify({status:"preview", timing:"estimated",layout:report.layout,directions:report.directions,
        focus:report.focus.map(({scene,beat,status})=>({scene,beat,status})),
        pronunciation:taken.flatMap(scene=>scene.beats.flatMap((beat,i)=>{
          const line=preparedSpeech.get(beat)!;
          return line!==beat.text || /[A-Za-z0-9]/.test(line) ? [{scene:scene.id,beat:i+1,changed:line!==beat.text}] : [];
        }))}));
      return;
    }
    for (const row of report.focus) {
      const cues = focusBindings.get(row.scene);
      if (cues) cues.push(row);
      else focusBindings.set(row.scene, [row]);
    }
  }
  // Темп музыки: названный в шапке — как есть; не названный — по самому файлу, с той
  // секунды, с которой музыка звучит в ролике. От него работают `snap` и якоря `m8`.
  let tempo: { bpm: number; offset: number; detected: boolean; confidence?: number } | null = null;
  if (pitch.music?.bpm) tempo = { bpm: pitch.music.bpm, offset: pitch.music.offset ?? 0, detected: false };
  else if (pitch.music) {
    const found = detectTempo(resolve(SRC, pitch.music.file), pitch.music.from ?? 0);
    if (found) {
      tempo = { bpm: found.bpm, offset: found.offset, detected: true, confidence: found.confidence };
      pitch.music = { ...pitch.music, bpm: found.bpm, offset: found.offset };
    }
  }
  // Кадр и кодирование приходят из ролика; умолчания — прежние числа.
  // Они входят в ключ сегмента: сменился размер или качество — кадры
  // обязаны пересобраться, а не прийти из кэша прежними.
  // Язык ролика — язык отказов этой сборки.
  const opts: RenderOpts = { ...DEFAULTS, ...pitch.frame,
    encode: { ...ENCODE, ...pitch.encode }, ...(pitch.motionBlur ? { motionBlur: pitch.motionBlur } : {}) };
  // Длина куска субтитров — одна на ролик: по ней режутся и субтитры кадра, и файл SRT.
  const subMax = subtitleMax(opts, pitch.safe, pitch.theme!, pitch.captions?.size ?? 1);
  // Зона слоя: без полосы названия части у края зоны площадки.
  const stageSafe = layerSafe(pitch, opts);
  // Одна названная сцена вместо всего ролика: этим живёт предпросмотр
  // на странице записи — человек прочитал такт и хочет увидеть, что
  // получилось, не пересобирая двадцать минут.
  //
  // Сегмент, собранный в одиночку, обязан быть тем же самым файлом,
  // что и в полном ролике, — иначе предпросмотр показывал бы одно,
  // а готовый ролик содержал другое.
  const requested = arg("out", `${TMP}/pitch.mp4`);
  if (!only && !pitch.music?.bpm) {
    const cues = [...(pitch.sfx ?? []),...taken.flatMap(s=>[...s.flash ?? [],...s.shake ?? [],...s.rgb ?? []])];
    const missing = cues.filter(c=>/^m\d/.test(c.at));
    if (missing.length) throw new Error(missing.map(c=>msg("build.sfxTempo",{at:c.at})).join(", "));
  }
  const exportMode = process.argv.includes("--result") && !process.argv.includes("--keys-only");
  if (!process.argv.includes("--keys-only")) mkdirSync(dirname(requested), { recursive: true });
  const targets = exportMode ? await stageOutput(requested,[
    arg("source-path",""), ...JSON.parse(arg("source-inputs","[]")).map((v:{path:string}) => resolve(SRC,v.path)),
    ...taken.map(s=>resolve(SRC,s.page))],only) : undefined;
  const out = targets?.out ?? requested;
  mkdirSync(CACHE, { recursive: true });
  const log: Array<Record<string, unknown>> = [];
  /** места субтитров, выбранные сборкой для сцен с `captions: auto` */
  const autoPlaces: Array<{ scene: string; position: string }> = [];

  /**
   * Звук одного такта: из кэша либо у движка. Возвращает файл и длину.
   *
   * Ключ считается на ТАКТ, а не на сцену: перезапись одного такта обязана
   * пересобирать только его, а не всю речь сцены. Отпечаток спрашивается
   * до вычисления ключа и подмешивается, только если непуст, — правило
   * то же, что и прежде, и оно живёт в `voiceCacheKeys`.
   */
  async function voiceRequest(speech:string,readOnly=false) {
    // Сдвиг высоты (`pitch`, полутоны) — обработка готовой записи, а не просьба к движку: запись
    // одна на любую высоту, и её смена не синтезирует такт заново (у сетевого движка — не платит).
    const { pitch, ...base } = voice as VoiceData & { pitch?: number };
    const fp = externalFingerprints?.get(speech) ?? await fingerprint(speech, base);
    if(readOnly)externalFingerprints?.set(speech,fp);
    const {key,previous,conflict} = voiceCacheKeys(speech, base, fp);
    let wav = `${CACHE}/${key}.wav`;
    // A real recording predating canonical option order remains paid material.
    // Keep a retry in its original directory, even across filesystem boundaries.
    if (!existsSync(wav) && engineFor(base).credential) {
      let pending:string|undefined;
      for(const dir of voiceCaches){
        const current=resolve(dir,key+".wav");
        if(existsSync(current)){wav=current;break;}
        pending??=existsSync(current+".pending")?current:undefined;
        for(const old of previous){
          const recording=resolve(dir,old+".wav");
          pending??=existsSync(recording+".pending")?recording:undefined;
          if(!existsSync(recording))continue;
          if(voicedBy(recording)!==base.engine||!(dur(recording)>0))
            throw new Error("Cannot verify an earlier voice recording. Check the cached audio and metadata before resuming.");
          if(readOnly)return {speech,base,wav:recording,key,pitch};
          const saved=JSON.parse(readFileSync(recording+".json","utf8"));
          writeFileSync(current+".json",JSON.stringify({...saved,file:current}));
          try { linkSync(recording,current); }
          catch (e) { if ((e as NodeJS.ErrnoException).code!=="EEXIST") throw e; }
          break;
        }
        if(existsSync(current)){wav=current;break;}
      }
      if(!existsSync(wav)&&pending)wav=pending;
      // Only a fresh charge needs these checks. Existing audio or a retry
      // receipt in either cache takes precedence over orphaned metadata.
      if(!pending && !existsSync(wav)){
        for(const dir of voiceCaches){
          if([key,...previous].some(id=>existsSync(resolve(dir,id+".wav.json"))||hasShiftedCopy(id)))
            throw new Error("Restore the missing recording from the paid voice cache before resuming.");
          if(conflict)for(const old of conflict.keys){
            const file=resolve(dir,old+".wav");
            if(existsSync(file)||existsSync(file+".pending")||existsSync(file+".json")||hasShiftedCopy(old))
              throw new Error(conflict.message);
          }
        }
      }
    }
    return {speech,base,wav,key,pitch};
  }

  type Recording={wav:string; key:string; spoken:number};
  function pitchFile(key:string,pitch:number){return `${CACHE}/${key}.pitch${pitch}.wav`;}
  async function voiceOf({speech,base,wav,key,pitch}:Awaited<ReturnType<typeof voiceRequest>>):Promise<Recording> {
    if (!existsSync(wav)) {
      // Запись идёт во временный файл и встаёт на место переименованием: сборки вариантов идут
      // параллельно в одном кэше, и соседняя читала недописанный файл («Invalid data»).
      const part = `${wav}.${process.pid}-${Date.now()}.part.wav`;
      const engine = engineFor(base);
      const commit = async () => {
        try {
          const said = await engine.synth(speech, base, part);
          writeFileSync(`${wav}.json`, JSON.stringify({ ...said, file: wav }));
          renameSync(part, wav);
        } finally { rmSync(part, { force: true }); }
      };
      if (engine.credential) {
        const authorized = process.argv.includes("--allow-paid");
        if (authorized) {
          providerKey(engine,base.key_env == null ? undefined : String(base.key_env));
          engine.prepareRequest?.();
        }
        await synthesizeOnce(wav,{authorized,retry},commit);
      } else await commit();
    }
    if (!pitch) return { wav, key, spoken: dur(wav) };
    // Высота меняется вместе со скоростью, а темп возвращается обратно: длина такта прежняя.
    const f = 2 ** (pitch / 12);
    const shifted = pitchFile(key,pitch);
    if (!existsSync(shifted)) {
      const part = `${CACHE}/${key}.pitch${pitch}.${process.pid}-${Date.now()}.part.wav`;
      try {
        execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", wav, "-af",
          `asetrate=${Math.round(48000 * f)},aresample=48000,atempo=${(1 / f).toFixed(6)}`, "-ar", "48000", "-ac", "1", part]);
        renameSync(part, shifted);
      } finally { rmSync(part, { force: true }); }
    }
    // Кто озвучил такт — тот же движок, что записал исходник: без этой пометки у сдвинутой записи
    // отчёт ключей говорил «неизвестно».
    if (!existsSync(`${shifted}.json`) && existsSync(`${wav}.json`)) {
      writeFileSync(`${shifted}.json`, JSON.stringify({ ...JSON.parse(readFileSync(`${wav}.json`, "utf8")), pitch }));
    }
    return { wav: shifted, key: md5(`${key}|pitch${pitch}`), spoken: dur(shifted) };
  }

  /**
   * Речь сцены целиком: такты подряд, одним файлом.
   *
   * Склейка идёт ЧЕРЕЗ ФАЙЛ СПИСКА, а не пересжатием: такты уже приведены
   * к формату договора, и второй проход через кодек менял бы звук, который
   * человек записал. Имя файла — от ключей тактов, поэтому перезапись
   * одного такта даёт другой файл склейки, а не берёт прежний из кэша.
   */
  function joinBeats(beats: BuiltBeat[]): string {
    if (beats.length === 1) return beats[0]!.__wav!;
    const key = md5(beats.map((b) => b.__key).join("|"));
    const out = `${CACHE}/join-${key}.wav`;
    if (!existsSync(out)) {
      const list = `${CACHE}/join-${key}.txt`;
      writeFileSync(list, beats.map((b) => `file '${b.__wav}'`).join("\n"));
      execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-f", "concat",
        "-safe", "0", "-i", list, "-ar", "48000", "-ac", "1", out]);
    }
    return out;
  }

  // Время ролика, с которого начинается очередная сцена: переход сдвигает
  // следующую сцену на свою длину раньше. Нужно для привязки переходов к долям
  // музыки; при сборке одной сцены его не знает никто, и привязка не делается.
  let clock = 0;
  let provisionalClock = false;
  const jobs: Array<() => Promise<void>> = [];
  const weights: number[] = [];
  const slots: Array<Array<Record<string, unknown>>> = [];
  const t0 = Date.now();
  const liveCameraFailed: Array<{ id: string; why: string }> = [];
  // The key and every drawing/mux consumer see the same capture observation.
  const captures = new Map<BuiltScene, ReturnType<typeof marksOf>>();
  for(const scene of taken)if(scene.overlay&&!scene.overlayRaw)scene.overlay=parseOverlay(JSON.stringify(scene.overlay));
  let recordings:Map<string,Recording>|undefined;
  const voiceWarnings: Array<Finding & { location: string }> = [];
  if(engineFor(voice).credential){
    const queue=new Map<string,{wav:string;at:string;record:()=>Promise<Recording>}>();
    const positions: Array<{ wav: string; location: string }> = [];
    for(const [sceneIndex,scene] of taken.entries())for(const [index,beat] of scene.beats.entries()){
      const speech=preparedSpeech.get(beat)!;
      if(!queue.has(speech)){
        const request=await voiceRequest(speech);
        queue.set(speech,{wav:request.wav,at:scene.id+"/b"+(index+1),record:()=>voiceOf(request)});
      }
      positions.push({ wav: queue.get(speech)!.wav, location: `s${sceneIndex+1}/b${index+1}` });
    }
    try {
      recordings=await voiceBatch(queue,voiceWidth,retry);
    } finally {
      // One original take can serve several beats or pitches. Keep its notices
      // in script order even when another request fails after a take was saved.
      for (const { wav, location } of positions) {
        if (!existsSync(wav)) continue;
        const warning = takeWarning(voiceMetadata(wav).warning, location);
        if (warning) {
          voiceWarnings.push(warning);
          process.stderr.write(warningLine(warning) + "\n");
        }
      }
    }
  }
  for (const s of taken) {
    // 1. Озвучка. Текст для синтеза ≠ текст на экране, и правила чтения
    //    принадлежат провайдеру: Silero молча пропускает латиницу, поэтому
    //    её переписывают кириллицей, а SpeechKit читает её сам.
    //    В кадре при этом остаётся исходное написание из `caption`.
    // Правила чтения выбираются по имени, названному данными голоса.
    // Обычно это имя движка, но у ПОСТОРОННЕЙ реализации имя — путь
    // к программе, и по нему правил не найти. Поэтому данные голоса
    // могут назвать правила прямо: `"rules": "silero"`. Без этого
    // внешний Silero молча проглатывал бы латиницу — тот самый дефект,
    // ради которого переписывание и заводилось.
    // Правила чтения называет ролик; данные голоса могут их перебить,
    // потому что чтение зависит и от того, кто читает. Имя движка
    // правилами больше не считается: инструмент не знает, на каком
    // языке ролик, и решать это за автора не вправе.
    // Такт за тактом: у каждого своя строка синтеза, свой ключ, свой звук
    // и своя длина. Начала тактов копятся по ходу — по ним расписание
    // картинки узнаёт, когда наступает каждый кусок речи.
    const starts: number[] = [];
    // Речь может начаться не с начала сцены (`speechAt`): сначала удар или картинка, потом голос.
    // Начала тактов сдвигаются вместе с ней — по ним сдвигаются и субтитры, и окна приглушения.
    const lead = s.beats.length ? s.speechAt ?? 0 : 0;
    let spoken = lead;
    for (const b of s.beats) {
      const speech = preparedSpeech.get(b)!;
      const got = recordings ? recordings.get(speech)! : await voiceRequest(speech).then(voiceOf).catch(error => {
        throw new Error(s.id + "/b" + (starts.length+1) + ": " + (error as Error).message);
      });
      b.__speech = speech;
      b.__wav = got.wav;
      b.__key = got.key;
      b.__spoken = got.spoken;
      starts.push(spoken);
      spoken += got.spoken;
    }
    s.__starts = starts;
    s.__spoken = spoken;
  }
  // Replan once with all measured beats, including the neighbours of each transition.
  // Authored SFX keep their original anchors. Automatic accents already refer to speech beats.
  if (pitch.cinematicFilm) {
    const timings = Object.fromEntries(taken.map(scene => [scene.id,
      scene.beats.map(beat => ({ duration: beat.__spoken! }))]));
    const directed = taken.filter(scene => scene.cinematic !== undefined);
    const selection = selectCinematicScenes(pitch.cinematicFilm, directed.map(scene => scene.id));
    const planned = planCinematicFilm(selection, timings);
    for (const [index, scene] of directed.entries()) {
      const plan = planned.scenes[index];
      if (!plan || plan.id !== scene.id) throw new Error(`Cinematic plan does not match scene "${scene.id}".`);
      const compiled = compileCinematicScene(plan, opts.fps);
      scene.overlay = cinematicOverlay(compiled.overlay);
      if (compiled.clip && scene.freezeAt === undefined) {
        scene.trim = compiled.clip.trim;
        scene.speed = compiled.clip.speed;
      }
      const incoming = planned.seams.find(seam => seam.to === plan.id);
      if (incoming) scene.transition = compileCinematicTransition(incoming);
      scene.stills = cinematicStills(plan);
      scene.tail = plan.tail;
      scene.duration = plan.duration;
    }
  }
  for (const s of taken) {
    const starts = s.__starts!;
    let spoken = s.__spoken!;
    const timeline: SpeechTiming = { starts, spoken, ends: s.beats.map((b, k) => starts[k]! + (b.__spoken ?? 0)) };
    const events = resolveEvents(s, timeline, SRC);
    if (events.length) s.events = events;
    const index = pitch.scenes.indexOf(s);
    const into = pitch.scenes[index + 1]?.transition ?? pitch.selection?.outgoing;
    const incoming = index > 0 ? s.transition : pitch.selection?.incoming;
    let placement: ReturnType<typeof place>;
    try {
      placement = place(s, timeline, events);
      if (events.length) s.contentDuration = placement.contentDuration;
      const { overlay, compiled, speed, freezeAt } = placement;
      if (freezeAt !== undefined) s.freezeAt = freezeAt;
      if (overlay) s.overlay = overlay;
      if (speed) s.speed = speed;
      if (compiled) s.__spotlights = compiled.resolved;
    } catch (e) {
      console.error(msg("build.sceneError", { id: s.id, why: (e as Error).message }));
      process.exit(2);
    }
    // Наезды к местам кликов живого дубля: клики лежат в файле отметок рядом с роликом.
    if (s.video) {
      const extra = s.cinematic !== undefined ? pitch.cinematicFilm?.scenes[s.cinematic]?.material.marks : undefined;
      captures.set(s, clipMarks(marksOf(resolve(SRC, s.page)), extra));
    }
    const take = s.video && needsTakeGeometry(s.autoZoom,s.overlay)
      ? cameraTake(resolve(SRC, s.page), captures.get(s), s, s.device ? opts : pitch.reframe ?? opts) : undefined;
    const portraitShare = pitch.reframe && !s.device ? (opts.width / opts.height) / (pitch.reframe.width / pitch.reframe.height) : 1;
    if (s.autoZoom && s.video) {
      const clicks = take?.clicks ?? [];
      // In a portrait crop the visible source width is much narrower than in the landscape
      // take. Keep the automatic subject box inside that width so a small element can grow;
      // an explicitly named size remains the author's choice.
      try { s.overlay = takeOverlay(s.overlay, take, s.autoZoom, portraitShare); }
      catch (e) { console.error(msg("build.autoZoomCollision", { id: s.id, why: (e as Error).message })); process.exit(2); }
      s.__autoZoom = clicks.length;
    }
    // Наезд над живым дублем исполняет браузер: сборка переснимает дубль его же скриптом с камерой
    // сцены, и сцена берёт пересъёмку уже без камеры по видео (live-camera.ts).
    let pendingCamera = false;
    if (s.video && s.overlay?.camera?.length) {
      const live = liveCamera(s, SRC, Boolean(pitch.reframe), opts, !process.argv.includes("--keys-only"));
      pendingCamera = "pending" in live;
      if (live.baked) {
        s.page = live.page;
        captures.set(s, marksOf(resolve(SRC, live.page)));
        if (live.trim) s.trim = live.trim;
        // Накладка из одной камеры после пересъёмки пуста, а пустая накладка — ошибка разбора.
        const { camera: _baked, ...rest } = s.overlay;
        s.overlay = cinematicOverlay(rest);
        if (live.recorded) process.stderr.write(msg("build.liveCamera", { id: s.id, file: live.page }) + "\n");
      } else if ("failed" in live) liveCameraFailed.push({ id: s.id, why: live.failed });
    }
    // Клип берётся уже переигранным: и длина сцены, и кадры считаются
    // по тому материалу, который попадёт в ролик.
    const clip = s.video ? preparedClips.get(editKey(s)) ?? prepareClip(resolve(SRC, s.page), s, CACHE, opts.fps) : "";
    if (!s.beats.length && s.video && s.freezeAt === undefined && s.duration === undefined) {
      // Длину задаёт сам материал: иначе сцена длилась бы только хвост
      // тишины, то есть мелькала бы. Названная `duration` сильнее файла: клип
      // длиннее неё обрезается, короче — достаивается последним кадром.
      spoken = dur(clip);
    }
    // Пауза на стыке сцен. Без неё длительность сцены равна длине реплики,
    // и следующая начинается ровно на последнем слоге предыдущей: граница
    // сцены попадает в речь, а не в тишину. Хвост задаётся данными
    // (`tail` у сцены или у питча) и добивается тишиной шагом ниже.
    // Переход в следующую сцену съедает конец этой: хвост тишины обязан быть
    // не короче перехода, иначе последние слова реплики ушли бы под чужую
    // картинку и наложились на речь следующей сцены.
    const length = durationFrames(sceneDuration(s, spoken, placement.tail), opts.fps);
    // Переход «в долю»: сцена продлевается до ближайшей доли музыки, чтобы
    // склейка пришлась на ритм. Сцена только растёт — речь не обрезается.
    // Глаз ловит смену кадра на середине перехода, а ухо слышит долю на пару кадров позже, чем
    // она звучит: поэтому на долю ставится середина перехода с упреждением в два кадра (pre-hit).
    const uncertainSegment = pendingCamera || (provisionalClock && into?.snap && pitch.music?.bpm && !only);
    if (pendingCamera) provisionalClock = true;
    const frames = only ? length : snapFrames(length, opts.fps, clock, into, pitch.music);
    s.__frames = frames;
    s.duration = frames / opts.fps;
    s.__spoken = spoken;
    s.__at = clock;
    clock += s.duration - (into ? overlapFrames(into, opts.fps) / opts.fps : 0);
    // На стыке с переходом затемнения нет: переход сам ведёт из сцены в сцену.
    if (incoming || into) {
      const fx: Record<string, unknown> = Object.assign({}, s.effects);
      const fade = { ...(fx.fade as Record<string, unknown> | undefined) };
      if (incoming) fade.in = 0;
      if (into) fade.out = 0;
      fx.fade = fade;
      s.effects = fx;
    }

    // 2. Сегмент: рендер или кэш.
    // Текст синтеза входит в ключ: смена правил чтения обязана пересобрать сегмент.
    const captions = s.captions ?? pitch.captions;
    const codeStyle = process.argv.includes("--code-style") ? 1 : undefined;
    const beatText = /"(?:style|reveal)":"beat"|data-kinetic="beat"/;
    const pageText = !s.video && existsSync(resolve(SRC, String(s.page))) ? readFileSync(resolve(SRC, String(s.page)), "utf8") : "";
    const musicBeats = pitch.music?.bpm && !only && (beatText.test(JSON.stringify(s.overlay ?? {})) || beatText.test(pageText))
      ? beatsWithin(s.__at ?? 0, s.duration!, pitch.music.bpm, pitch.music.offset ?? 0) : undefined;
    const reframe = pitch.reframe && ((s.provider === "page" && !s.nativePortrait) || s.video) ? pitch.reframe : null;
    const pageFrame = stageFrame(pitch, s, opts);
    const stageBase = {
      ...stageScene(s, pitch, SRC, { duration: s.duration!, starts, spoken, events }),
      __frames: frames, subMax: subtitleMax(opts, pitch.safe, (s.theme ?? pitch.theme) as Record<string, string>, captions?.size ?? 1),
      codeStyle, ...(musicBeats ? { musicBeats } : {}),
    };
    // Эмодзи и картинки стикеров слой получает готовыми, а их отпечаток идёт
    // в ключ: иначе замена картинки под тем же именем не пересобрала бы сцену.
    let assets: ReturnType<typeof assetsForScene>;
    try {
      assets = assetsForScene(s, SRC, pitch, CACHE);
    } catch (e) {
      console.error(msg("build.sceneError", { id: s.id, why: (e as Error).message }));
      process.exit(1);
    }
    // Плоская кнопка может иметь меньше краёв, чем пустой декоративный фон. У auto есть
    // более сильное свидетельство: прямоугольники целей, уже названных сценой и камерой.
    // Их меряет тот же рендер, который рисует пробный кадр; ручное место не меняем.
    const sceneStage = { ...stageBase, emoji: assets.emoji, __stickers: assets.stickers };
    // One device layout drives the caption obstacles and both film branches.
    const dev=s.video ? clipDevice(clip,s.device,opts,s.overlay) : undefined;
    const fitMaterial=(fill:string)=>{
      const screen=dev?.layout.screen;
      return screen ? `scale=${screen.w}:${screen.h},pad=${opts.width}:${opts.height}:${screen.x}:${screen.y}:color=${fill}`
        :fitFilter(s.fit, opts.width, opts.height, fill);
    };
    const inWindow=(area:readonly number[],pose:{x:number;y:number;z:number},width=opts.width*pose.z,height=opts.height*pose.z)=>{
      const offset=(full:number,size:number,centre:number)=>full<size ? (full-size)/2
        : Math.max(0,Math.min(full-size,centre*full-size/2));
      return {left:area[0]!*width-offset(width,opts.width,pose.x),top:area[1]!*height-offset(height,opts.height,pose.y),
        width:area[2]!*width,height:area[3]!*height};
    };
    let captionPos = captions?.style === "none" ? undefined : s.captionsAt ?? captions?.position;
    if (captionPos === "auto") {
      const zone = stageSafe ?? { top: Math.round(opts.height * 0.03), bottom: Math.round(opts.height * 0.03) };
      const theme = (s.theme ?? pitch.theme) as Record<string, string>;
      const selectors = [...new Set([s.mustRead, s.target].filter((x): x is string => typeof x === "string" && x !== "body" && x.trim() !== ""))];
      const materialTargets = s.__cinematicMaterial ? [...new Set((s.overlay?.actions ?? []).map(action => action.target))] : [];
      const targets = [...selectors.map((target) => ({ t: s.duration! / 2, anchor: { target } })),
        ...materialTargets.map(target => ({ t: 0, anchor: { target } })),
        ...((s.focus as Array<{ sel: string; at: string }> | undefined) ?? []).map((f) => ({
          t: anchorSeconds(f.at, starts.length ? starts : [0], s.contentDuration ?? s.duration, s.beats.map((b, i) => starts[i]! + (b.__spoken ?? 0))),
          anchor: { target: f.sel } })),
        ...(s.overlay?.camera ?? []).filter((c) => c.target).map((c) => ({
          t: Math.min(s.duration! - 1 / opts.fps, c.at + (c.move ?? 0.9) + c.hold / 2),
          // The slide shorthand el2 is resolved by the camera's target helper, not querySelector.
          anchor: /^el\d+$/.test(c.target!) ? { cue: c.target! } : { target: c.target! } }))];
      const crop = pitch.reframe && s.provider === "page" && !s.nativePortrait ? pitch.reframe : undefined;
      const k = crop ? opts.height / crop.height : 1;
      const cameraCues = (dev?.overlay ?? s.overlay)?.camera ?? [];
      const takePath = take?.path ?? [];
      const share = pitch.reframe ? (opts.width / opts.height) / (pitch.reframe.width / pitch.reframe.height) : 1;
      const subjects = cameraCues.flatMap((c) => {
        if (!c.area) return [];
        const t = Math.min(s.duration! - 1 / opts.fps, c.at + (c.move ?? 0.9) + c.hold / 2);
        if (!pitch.reframe || dev) {
          const base = {left:c.area[0]*opts.width,top:c.area[1]*opts.height,width:c.area[2]*opts.width,height:c.area[3]*opts.height};
          if(!s.video)return [base];
          const pose=perspectivePose(cameraCues,t,takePath);
          return pose.z===1 ? [base] : [base,inWindow(c.area,pose)];
        }
        if (!s.video) return []; // Page targets are measured in the actual cropped render below.
        const pose = s.autoZoom || captures.get(s)
          ? overviewWindowPose(cameraCues, t, takePath, share, s.duration!) : windowPose(cameraCues, t, takePath, share);
        const height = opts.height * pose.z;
        const top = height < opts.height ? (height - opts.height) / 2
          : Math.max(0, Math.min(height - opts.height, pose.y * height - opts.height / 2));
        // Portrait captions span the viewport width. Protect the focused element's vertical
        // band even as the horizontal window follows it or the recorded cursor.
        return [{ left: 0, top: c.area[1] * height - top, width: opts.width,
          height: c.area[3] * height }];
      });
      captionPos = await autoBand({ frame: { width: opts.width, height: opts.height }, zone,
        share: bandShare({ width: opts.width, height: opts.height }, Boolean(pitch.safe), captions?.size ?? 1),
        bands: s.__cinematicMaterial ? ["top", "bottom"] : undefined,
        subjects,
        ...(s.video
          ? { clip: { file: clip, from: s.freezeAt ?? 0, to: s.freezeAt !== undefined ? s.freezeAt + 0.5 : s.duration!,
            vf: fitMaterial(ffmpegColour(theme["--sc-letterbox"]!)) } }
          : { render: async () => {
            const got = await renderScene({ ...s, ...sceneStage, stills: undefined, captionStyle: "none", codeStyle },
              { ...pageFrame, at: s.duration! / 2, probes: targets });
            const shot = got.shots[0]!;
            // A focus may be measured at another moment than this screenshot; its crop window
            // then has another x. Protect its vertical band across the whole portrait lane.
            return { image: shot.buf, subjects: got.rects.map((r) => crop
              ? { left: 0, top: r.top * k, width: opts.width, height: r.height * k } : r) };
          } }) });
      autoPlaces.push({ scene: s.id, position: captionPos });
    }
    // Доли музыки внутри сцены, в секундах сцены, — только сцене, где фраза бьёт в долю (`beat`):
    // они зависят от места сцены в ролике, и сцена без такой фразы не должна пересобираться,
    // когда сдвигается от правки соседей.
    // Всё, что слой знает о сцене сверх её данных: эмодзи, стикеры, стиль
    // подписи и речь по тактам для субтитров.
    const stage = { ...sceneStage, ...(captionPos ? { captionPos } : {}) };
    // Нарисованная сцена помнит, чем её рисовать: переход общим элементом снимает с неё
    // кадр без предмета уже после того, как сегмент готов (или взят из кэша).
    const material = { ...s, ...stage } as RenderScene;
    const pageMaterial = pageFrame.crop ? { ...material, __layerPart: "scene" as const } : material;
    if (s.video) s.__layer = { ...material, stills: undefined, __overlayOnly: true };
    else s.__render = { ...material, stills: undefined };
    // В ключ сегмента входят строки синтеза ВСЕХ тактов и их начала:
    // от первых зависит звук, от вторых — расписание картинки, и оба
    // обязаны пересобирать кадр.
    // Место сцены в ролике в ключ не входит: оно меняется от правки любой
    // сцены раньше, а кадры этой сцены от него не зависят.
    // Кадрируется ли сцена из горизонтального кадра — часть ключа: тот же материал в том же
    // кадре выглядит иначе, если его не перекладывают, а вырезают окном.
    // Контрольные кадры снимаются из готового ролика и сегмента не меняют: в ключ они не входят.
    const baseKey = keyOf({ ...sceneForSegmentKey(s), __speech: s.beats.map((b) => b.__speech), __starts: starts,
      ...(s.eventCues?.length ? { __eventAudio: s.eventCues.map(cue => cue.file && md5file(resolve(SRC, cue.file))) } : {}),
      // Тема, которой рисуется слой: у слайда она вписана и в страницу, а у видеосцены страница —
      // клип, и без темы в ключе правка темы в шапке отдавала из кэша сегмент со старым слоем.
      __theme: s.theme ?? pitch.theme, __safe: stageSafe ?? null,
      __capture: captures.get(s) ?? null,
      __frameObservationVersion: codeStyle ? 11 : 10,
      ...(s.beats.some(b => b.focus?.alsoVisible?.length) ? { __companionProbes: 2 } : {}),
      __assets: assets.hash, __captions: captions ?? null, __captionPos: captionPos, __reframe: reframe,
      __bare: process.env.AGENTIC_SCREENCAST_BARE === "1", __musicBeats: musicBeats ?? null },
      voice, opts, SRC);
    const receiptFile = `${CACHE}/${baseKey}.render-inputs.json`;
    const verifiedKey = s.video ? baseKey : reusableSegment(receiptFile, SRC);
    let key = verifiedKey ?? baseKey;
    let seg = `${CACHE}/${key}.mp4`;
    const fromCache = verifiedKey !== undefined && existsSync(seg) && existsSync(seg + ".geometry.json");
    // A resolved selector is structural evidence. Applying the focus can
    // start a CSS effect, so observe it before any fresh scene capture.
    const cues = focusBindings.get(s.id);
    if(directed.has(s.id)&&!process.argv.includes("--keys-only")){
      try {phases[s.id]=await measuredDirection(pageMaterial,pageFrame,editEdges(pitch.scenes,s,pitch.selection));}
      catch(error){throw new Error(s.id+"/measured: "+(error as Error).message.split("\n")[0]);}
    }
    if (!fromCache && cues) {
      const focus = await inspectMeasuredFocus(pageMaterial, pageFrame, timeline, cues);
      measuredFocus.push(...focus);
      const failures = focus.filter(row => row.status === "failed").map(focusFailure);
      if (failures.length) {
        if (process.argv.includes("--summary") || process.argv.includes("--result")) console.log(JSON.stringify({ status:"blocked", phase: "timing", focus: measuredFocus, failures }));
        for (const failure of failures) console.error(failure);
        process.exitCode = 2;
        return;
      }
    }
    const renderInputs: RenderInput[] = [];
    // A render without a valid receipt uses private files until pixels and observations are both ready.
    if (!s.video && !fromCache && !process.argv.includes("--keys-only")) {
      key = md5(randomUUID());
      seg = `${CACHE}/${key}.mp4`;
    }
    // Сегмент пишется во временный файл и встаёт на место одним переименованием: две сборки с общим
    // кэшем (например, два языка одновременно) иначе видели чужой недописанный файл как готовый и
    // склеивали повреждённое видео.
    const part = `${seg}.${process.pid}.part.mp4`;
    // Экранная половина слоя поверх окна: подписи, титры, карточки — в новом кадре и в
    // его безопасной зоне. Камеры, выносок и стикеров в ней нет: они привязаны к предмету
    // и едут вместе с окном в предметной половине. Карточка «у фокуса» встаёт наверх:
    // середину окна занимает сама цель.
    // Лупы сцены: момент и предмет. Прямоугольник предмета на странице меряет рендер (он
    // знает вёрстку), у видео — доли кадра. Лупа ложится на готовый сегмент.
    const loupes = s.overlay?.loupe ?? [];
    // Наезды с названным увеличением на цель-селектор: прямоугольник цели меряет рендер, чтобы
    // отчёт назвал увеличение, при котором цель не помещается в кадр.
    // Проход по цели (`pan`) её целиком и не вписывает — обрезка там задумана, её не называют.
    // Cinematic DOM cameras clamp their requested scale to the occupied region in cuePose.
    const pushes = (s.overlay?.camera ?? []).filter((c) => s.cinematic === undefined && c.scale !== undefined && c.target && !c.pan);
    const loupeProbes = [...loupes.map((l) => ({ t: l.at, anchor: l })), ...pushes.map((c) => ({ t: c.at, anchor: { cue: c.target } }))];
    /**
     * Что геометрия фокуса и лупы сделала не так, как просил сценарий: лупа с уменьшенным
     * увеличением (предмет не вошёл бы в линзу предельного размера), наезд, при котором цель
     * не помещается в кадр, лупа, чей предмет вне окна кадрирования. Пишется в отчёт сцены и
     * рядом с сегментом, чтобы сцена из кэша отчитывалась так же.
     */
    // Читаемость: кегль самого мелкого текста цели каждого фокуса в середине его удержания, в точках
    // готового кадра. Порог — доля короткой стороны кадра (LEGIBLE_SHARE): 48 точек на 1080.
    const legibleProbes = (s.overlay?.camera ?? []).filter((c) => c.target)
      .map((c) => ({ t: Number((c.at + (c.move ?? 0.9) + c.hold / 2).toFixed(3)), target: c.target! }));
    const wide = opts.width > opts.height;
    const legibleMin = Math.round(Math.min(opts.width, opts.height) * (wide ? LEGIBLE_SHARE_WIDE : LEGIBLE_SHARE));
    let legibleGot: Array<{ t: number; target: string; px: number | null }> = [];
    let cutsGot: Array<{ t: number; target: string; text: string[] }> = [];
    // Цель фокуса обязана быть на экране, когда камера к ней приходит: пункт слайда до своего
    // момента скрыт, и камера шла к пустому месту.
    const unseenProbes = (s.overlay?.camera ?? []).filter((c) => c.target)
      .map((c) => ({ t: Number((c.at + (c.move ?? 0.9)).toFixed(3)), target: c.target! }));
    let unseenGot: Array<{ t: number; target: string }> = [];
    // Мелкий текст в вертикальном кадре — вся страница, когда элементы вошли: у встроенного слайда
    // строки от 36 точек на 1080, у своей страницы автора — от 48, как любой текст, который читают
    // на телефоне (у слайда вёрстка своя и разреженная, у страницы — чужая и плотная).
    const smallProbe = (s.provider === "slides" || s.provider === "page") && opts.height > opts.width
      ? { t: Number((s.duration! * 0.9).toFixed(3)), min: Math.round(opts.width * (s.provider === "page" ? LEGIBLE_SHARE : SMALL_SHARE)) } : undefined;
    let smallGot: Array<{ text: string; px: number }> = [];
    // Текст за безопасной зоной ленты: на серединах удержаний камеры и у конца сцены, когда всё вошло.
    const unsafeProbe = stageSafe && pitch.safe && !s.video
      ? { times: [...new Set([...(s.overlay?.camera ?? []).map((c) => Number((c.at + (c.move ?? 0.9) + c.hold / 2).toFixed(3))),
        Number((s.duration! * 0.9).toFixed(3))])].filter((t) => t < s.duration!), safe: stageSafe } : undefined;
    let outsideGot: Array<{ t: number; text: string; side: string }> = [];
    // Кусок субтитра, легший больше чем в две строки, — по отрисованному кадру, в любом пути рендера.
    let linesGot = { lines: 0, text: "" };
    const draw: typeof renderScene = async (...a) => {
      const r = await renderScene(...a);
      renderInputs.push(...r.renderInputs);
      if ((r.captionLines?.lines ?? 0) > linesGot.lines) linesGot = r.captionLines!;
      if (r.outside?.length) outsideGot = r.outside;
      return r;
    };
    const geometry = (items: LoupeAt[], frame: { width: number; height: number }, cams: Array<{ at: number; scale: number; rect: Rect }>,
      observations: FrameObservation[]): Record<string, unknown> => {
      const lens = items.flatMap(({ loupe, rect, floor }) => {
        const g = loupeLayout(loupe, rect, frame, floor);
        const outside = !loupeVisible(rect,frame);
        return g.k < g.asked - 0.005 || outside
          ? [{ at: loupe.at, asked: g.asked, scale: Number(g.k.toFixed(2)), ...(outside ? { outside: "the subject is outside the reframed window" } : {}) }] : [];
      });
      const push = cams.flatMap(({ at, scale, rect }) => {
        const fit = fitScale(rect.width / frame.width, rect.height / frame.height);
        return scale > fit + 0.005 ? [{ at, scale, fits: Number(fit.toFixed(2)) }] : [];
      });
      const legibility = legibleGot.filter((l) => l.px !== null).map((l) => ({ at: l.t, target: l.target, px: l.px!, min: legibleMin }));
      const cut = cutsGot.map((c) => ({ at: c.t, target: c.target, text: c.text }));
      const unseenAt = unseenGot.map((u) => ({ at: u.t, target: u.target }));
      const small = smallGot.length ? { at: smallProbe!.t, min: smallProbe!.min, lines: smallGot.slice(0, 5) } : undefined;
      const out = { ...(linesGot.lines > 2 ? { captionLines: linesGot } : {}), ...(outsideGot.length ? { outside: outsideGot } : {}), ...(lens.length ? { loupes: lens } : {}), ...(push.length ? { pushes: push } : {}),
        ...(legibility.length ? { legibility } : {}), ...(cut.length ? { cut } : {}), ...(unseenAt.length ? { unseen: unseenAt } : {}), ...(small ? { small } : {}) };
      return observations.length ? { ...out, frameObservations: observations,
        observationStage: s.video && s.freezeAt === undefined ? "screen-overlay-before-encoding" : "browser-before-encoding",
        ...(loupes.length || opts.motionBlur ? { composite: true } : {}) } : out;
    };
    const camRects = (rects: Rect[]): Array<{ at: number; scale: number; rect: Rect }> =>
      pushes.map((c, i) => ({ at: c.at, scale: c.scale!, rect: rects[loupes.length + i]! }));
    // Наезды по области клипа или страницы меряются долями кадра без рендера.
    // У клипа в рамке устройства камера ведёт по областям, переведённым в экран рамки
    // (`clipDevice`), поэтому и мерить надо их.
    const areaPushes = (ov: SceneOverlay | undefined = s.overlay): Array<{ at: number; scale: number; rect: Rect }> => (ov?.camera ?? [])
      .filter((c) => c.scale !== undefined && c.area)
      .map((c) => ({ at: c.at, scale: c.scale!, rect: { left: c.area![0] * opts.width, top: c.area![1] * opts.height, width: c.area![2] * opts.width, height: c.area![3] * opts.height } }));
    const byFractions = (l: NonNullable<typeof s.overlay>["loupe"] extends (infer U)[] | undefined ? U : never): { left: number; top: number; width: number; height: number } => {
      if (l.target) throw new Error(msg("build.loupeTarget", { id: s.id }));
      const b = l.area ?? [l.point![0], l.point![1], 0, 0];
      return { left: b[0] * opts.width, top: b[1] * opts.height, width: b[2] * opts.width, height: b[3] * opts.height };
    };
    const sceneTheme = (s.theme ?? pitch.theme) as Record<string, string> | undefined;
    // Страница горизонтального сценария в другом формате: предметная половина рисуется
    // в исходном кадре с плотностью, при которой окно даёт кадр нужной высоты, и
    // снимается окном у цели; экранная половина — в новом кадре; сборка кладёт вторую
    // на первую и затемняет входы, как затемнил бы слой.
    const observe = s.beats.flatMap((b, beat) => {
      const start = starts[beat]!, end = timeline.ends[beat]!;
      const samples = beatSampleFrames(start, end, frames, opts.fps);
      if (b.focus?.hold && (samples.length === 1 || b.focus.alsoVisible?.length)) {
        const range = beatFrameRange(start, end, frames, opts.fps);
        if (range) return [...new Set([range.first, ...samples, range.last])].map(frame => ({ beat, frame }));
      }
      return samples.map(frame => ({ beat, frame }));
    });
    if (!s.beats.length) {
      for (const frame of beatSampleFrames(0, frames / opts.fps, frames, opts.fps)) observe.push({ beat: -1, frame });
    }
    const requestedFrames = new Set(observe.map(sample=>sample.frame));
    for (const event of events) {
      for (const span of event.caption ? [event, event.caption] : [event]) {
        const frame = eventFrame((span.start + span.end) / 2, starts, frames, opts.fps);
        if (!requestedFrames.has(frame)) observe.push({beat:-1,frame});
        requestedFrames.add(frame);
      }
    }
    for (const phase of phases[s.id]??[]) {
      const frame=Math.round(phase.time*opts.fps);
      if(!requestedFrames.has(frame)) observe.push({beat:-1,frame});
    }
    observe.sort((a,b)=>a.frame-b.frame);
    const reframePage = async (material: RenderScene): Promise<Record<string, unknown>> => {
      const src = reframe!;
      const sceneDir = `${CACHE}/${key}.scene.frames`, screenDir = `${CACHE}/${key}.screen.frames`;
      try {
        mkdirSync(sceneDir, { recursive: true });
        mkdirSync(screenDir, { recursive: true });
        const a = await draw(material,
          { ...pageFrame, observe, material: Boolean(s.__cinematicMaterial), probes: loupeProbes, legible: legibleProbes, cuts: legibleProbes, unseen: unseenProbes });
        legibleGot = a.legible ?? [];
        cutsGot = a.cuts ?? [];
        unseenGot = a.unseen ?? [];
        a.shots.forEach((shot, i) => writeFileSync(`${sceneDir}/${String(i).padStart(5, "0")}.png`, shot.buf));
        // Предмет лупы — в координатах окна: его прямоугольник на исходном кадре минус левый край
        // окна в момент лупы, в точках нового кадра.
        const b = await draw({ ...s, ...stage, overlay: screenOverlay(s.overlay), __overlayOnly: true, __layerPart: "screen",
          __materialFrames: projectedMaterial(a, opts), beats: s.beats.length, starts, theme: s.theme ?? pitch.theme },
          { ...opts, observe });
        const screenByFrame = new Map(b.observations.map(sample => [sample.frame, sample]));
        for (const sample of a.observations) {
          const screen = screenByFrame.get(sample.frame);
          if (screen?.captionText) sample.captionText = screen.captionText;
          if (screen?.layoutText) sample.layoutText = [sample.layoutText, screen.layoutText].filter(Boolean).join(" / ");
        }
        const k = opts.height / src.height;
        const items: LoupeAt[] = loupes.map((loupe, li) => {
          const r = a.rects[li]!, x = a.shots[Math.min(a.shots.length - 1, Math.round(loupe.at * opts.fps))]?.x ?? 0;
          return { loupe, rect: projectRect(r, x, k), floor: b.floor };
        });
        b.shots.forEach((shot, i) => writeFileSync(`${screenDir}/${String(i).padStart(5, "0")}.png`, shot.buf));
        const e = opts.encode!;
        const fx = (s.effects as { fade?: { in?: number; out?: number } } | undefined)?.fade;
        const fin = fx?.in ?? 0.35, fout = fx?.out ?? 0.35;
        const fade = [fin > 0 ? `fade=t=in:st=0:d=${fin}` : "", fout > 0 ? `fade=t=out:st=${Math.max(0, s.duration - fout)}:d=${fout}` : ""]
          .filter(Boolean).join(",") || "null";
        await ff(["-nostdin", "-y", "-loglevel", "error",
          "-framerate", String(opts.fps), "-i", `${sceneDir}/%05d.png`, "-framerate", String(opts.fps), "-i", `${screenDir}/%05d.png`,
          ...withLoupes(["-filter_complex", `[0:v]scale=${opts.width}:${opts.height}:flags=lanczos[a];[a][1:v]overlay=0:0:format=auto,${fade}[v]`,
            "-map", "[v]"], items, opts, sceneTheme),
          "-c:v", "libx264", "-preset", e.preset, "-crf", String(e.crf), "-pix_fmt", e.pix, "-g", String(opts.fps * 2), part]);
        renameSync(part, seg);
        return geometry(items, opts, [], a.observations);
      } finally {
        rmSync(sceneDir, { recursive: true, force: true });
        rmSync(screenDir, { recursive: true, force: true });
      }
    };
    if (process.argv.includes("--keys-only")) {
      // Строка синтеза и длительность печатаются здесь, потому что больше
      // их взять неоткуда: полный отчёт даёт только суммарную длительность
      // готового файла, а ответ движка сохраняется рядом с записью и в этот
      // отчёт не попадает.
      // Без строки нечем сверить правила чтения до и после переезда,
      // без длительности нечем замерить бюджет хронометража.
      // Чем озвучена сцена — вопрос, на который сборка обязана отвечать:
      // записанный человеком голос и синтез дают правдоподобную
      // длительность одинаково, и без этого поля их не различить.
      // Ответ берётся из того, что сказал сам движок, а не из данных
      // голоса: данные говорят, кого просили, ответ — кто сделал.
      // Такты перечисляются поимённо: у каждого свой ключ, своя строка
      // синтеза, своя длина и своё начало в сцене. Без этого перезапись
      // одного такта неотличима снаружи от перезаписи всей сцены —
      // суммарная длительность в обоих случаях меняется одинаково.
      log.push({ id: s.id,
        ...(uncertainSegment ? {key:null,cached:null,duration:null,estimatedDuration:s.duration,
          pending:pendingCamera ? "live-camera" : "music-snap"}
          : provisionalClock && musicBeats !== undefined ? {key:null,cached:null,duration:s.duration,pending:"music-beats"}
          : {key,cached:Boolean(fromCache),duration:s.duration}),
        beats: s.beats.map((b, bi) => ({
          key: b.__key, speech: b.__speech, voiced: voicedBy(b.__wav!),
          spoken: Number((b.__spoken ?? 0).toFixed(3)),
          starts: Number((starts[bi] ?? 0).toFixed(3)),
        })),
        ...(events.length ? { events: eventReceipt(s.eventCues!, events) } : {}),
        voiced: s.beats.length ? voicedBy(s.beats[0]!.__wav!) : events.some(e => e.speaker && e.levels) ? "local" : "silent",
        spoken: Number(spoken.toFixed(3)) });
      s.__seg = seg; s.__wav = s.beats.length ? joinBeats(s.beats) : ""; s.__key = key;
      continue;
    }
    // Дальше — дорогая часть сцены: кадры, сегмент, звук. Она зависит только от самой сцены,
    // поэтому сцены рисуются по нескольку сразу (`AGENTIC_SCREENCAST_JOBS`), каждая — своим
    // браузером от первого кадра до последнего, как и прежде. Отчёт сцены копится в её ячейке
    // и встаёт в общий по порядку сценария.
    const slot: Array<Record<string, unknown>> = [];
    slots.push(slot);
    // Сколько памяти займут снимки сцены до кодирования: кадры PNG держатся в памяти целиком.
    // Точнее не нужно — это только очередь, которая не даёт крупным сценам собраться разом.
    weights.push(frames * opts.width * opts.height * (opts.scale ?? 1) ** 2 * PNG_BYTES_PER_PIXEL);
    jobs.push(async () => {
      const at = pitch.scenes.indexOf(s) + 1;
      let notes: Record<string, unknown> = {};
      const of = pitch.scenes.length;
      if (fromCache) {
        process.stderr.write(msg("build.sceneCached", { at, of, id: s.id }) + "\n");
        const noted = existsSync(`${seg}.geometry.json`) ? JSON.parse(readFileSync(`${seg}.geometry.json`, "utf8")) as Record<string, unknown> : {};
        slot.push({ id: s.id, cached: true, key: key.slice(0, 10), frames, ...noted, ...(s.video ? {} : {inputs: JSON.parse(readFileSync(receiptFile, "utf8")).inputs}) });
      } else if (s.video && s.freezeAt !== undefined) {
        process.stderr.write(msg("build.sceneRender", { at, of, id: s.id, frames }) + "\n");
        const src = clip;
        if (!existsSync(src)) throw new Error(msg("build.noPage", { path: src }));
        if (s.freezeAt >= dur(src)) throw new Error(msg("build.freezePast", { id: s.id }));
        const still = `${CACHE}/${key}.freeze.png`;
        const html = `${CACHE}/${key}.freeze.html`;
        const frozen = await frozenPage(material, src, s.freezeAt, { still, html }, pageFrame, s.fit, dev);
        // Подсветка обязана ложиться НА ПРЕДМЕТ. Области названы долями кадра, и промах в доле
        // виден только на готовом ролике — там, где зритель смотрит на пустое место и не понимает,
        // о чём подпись. Поэтому каждая область проверяется по самому замороженному кадру.
        const theme = sceneTheme ?? resolveTheme(undefined);
        const fit = dev ? undefined : fitFilter(s.fit, pageFrame.width, pageFrame.height, ffmpegColour(theme["--sc-letterbox"]!));
        for (const cue of s.overlay?.camera ?? []) {
          if (!cue.area) continue;
          const contrast = areaContrast(still, cue.area, fit);
          if (contrast < EMPTY_AREA_CONTRAST) {
            throw new Error(msg("build.cameraEmpty", { id: s.id, area: cue.area.join(", "),
              contrast: contrast.toFixed(1), minimum: EMPTY_AREA_CONTRAST }));
          }
        }
        if (pageFrame.crop) {
          notes = await reframePage(frozen);
        } else {
          const { shots, observations, rects, floor } = await draw(frozen, { ...pageFrame, observe, probes: loupeProbes });
          const items = loupes.map((loupe, li) => ({ loupe, rect: rects[li]!, floor }));
          await encode(shots, part, opts, withLoupes([], items, opts, sceneTheme));
          renameSync(part, seg);
          notes = geometry(items, opts, [...camRects(rects), ...areaPushes(dev?.overlay ?? s.overlay)], observations);
        }
        slot.push({ id: s.id, cached: false, key: key.slice(0, 10), frames, freezeAt: s.freezeAt, ...(reframe && !dev ? { reframe: true } : {}), ...notes });
      } else if (s.video) {
        process.stderr.write(msg("build.sceneVideo", { at, of, id: s.id }) + "\n");
        // Материал — готовый файл: кадры берутся из него, а не рисуются.
        // Он приводится к кадру ролика (размер, темп, качество, формат
        // пикселей) и к длине сцены: короче — достаивается последним кадром,
        // длиннее — обрезается. Иначе склейка получила бы сегмент с чужими
        // параметрами, и готовый файл разъехался бы со звуком.
        const src = clip;
        if (!existsSync(src)) throw new Error(msg("build.noPage", { path: src }));
        const e = opts.encode!;
        // В рамке клип масштабируется в экран рамки и ставится на его место; фон вокруг и
        // корпус рисует слой композиции.
        // Кадрирование в другой формат (кроме клипа в рамке — рамку раскладывают заново):
        // клип ставится в свой горизонтальный кадр, а новый кадр вырезается из него окном.
        const cut = reframe && !dev ? reframe : null;
        const fw = cut ? cut.width : opts.width, fh = cut ? cut.height : opts.height;
        // Поля вокруг клипа другой пропорции — цвет полей темы сцены, а не чёрный на любой теме.
        const fill = ffmpegColour(sceneTheme!["--sc-letterbox"]!);
        const base = (cut ? fitFilter(s.fit,fw,fh,fill) : fitMaterial(fill)) + ","
          + `fps=${opts.fps},tpad=stop_mode=clone:stop_duration=3600,trim=duration=${s.duration},setpts=PTS-STARTPTS`;
        const overlay = dev ? dev.overlay : s.overlay;
        const device = dev ? { __device: { html: dev.html, css: DEVICE_CSS } } : {};
        const transition = (s.effects as { fade?: { in?: number; out?: number } } | undefined)?.fade;
        const fadeIn = transition?.in ?? 0.3;
        const fadeOut = transition?.out ?? 0.3;
        const fade = [fadeIn > 0 ? `fade=t=in:st=0:d=${fadeIn}` : "",
          fadeOut > 0 ? `fade=t=out:st=${Math.max(0, s.duration - fadeOut)}:d=${fadeOut}` : ""]
          .filter(Boolean).join(",") || "null";
        const sceneDir = `${CACHE}/${key}.scene.frames`;
        const screenDir = `${CACHE}/${key}.screen.frames`;
        // Слой поверх клипа рисуется и ради ПОДСКАЗКИ, а не только ради карточек: сцена с речью
        // над готовым материалом — обычный случай такого ролика, и прежде её реплика не попадала
        // в кадр вовсе, потому что слой заводился только по полю `overlay`.
        // `AGENTIC_SCREENCAST_BARE=1` — сборка без слоя поверх клипа: так проверка сравнивает
        // сам клип в окне кадрирования с его кадром, без затенения и подписей.
        const needsOverlay = process.env.AGENTIC_SCREENCAST_BARE !== "1"
          && (Boolean(s.overlay) || s.beats.length > 0 || events.some(e => e.caption) || Boolean(dev));
        // Наезд НАД ВИДЕО делает сборка, и тогда слой делится надвое: подсветка с затенением
        // ложится ПОД наезд и едет вместе с картинкой, а карточки и подсказка — ПОВЕРХ него и
        // остаются прежнего размера. Одним слоем это не выразить: либо текст карточки растёт
        // вместе с кадром и не помещается, либо подсветка стоит на месте, пока кадр приближается.
        // В кадрировании наезда нет: окно и есть наезд — оно ведёт область фокуса.
        // Окно, которое следует за курсором (`follow: "cursor"`), берёт путь курсора из дубля.
        const cursorPath = overlay?.camera?.some((c) => c.follow) ? take?.path ?? [] : [];
        // Размытие движения (`motionBlur`) у наезда по видео: камера считается на подкадрах, и
        // подкадры одного кадра усредняются. Кадр клипа внутри своего периода не меняется (подкадры —
        // его копии), поэтому размывается только движение камеры, а удержание остаётся резким.
        const sub = opts.motionBlur ? opts.motionBlur.samples : 1;
        const camera = cut ? null : cameraPerspective(overlay?.camera ?? [], opts.fps * sub, cursorPath);
        const windowCues = overlay?.camera ?? [];
        const uiOverview = Boolean(cut && (s.autoZoom || captures.get(s)));
        const windowShare = cut ? (opts.width / opts.height) / (cut.width / cut.height) : 1;
        // Верх полосы субтитров в кадре сцены: его знает экранная половина слоя.
        let floor = opts.height;
        let screenObservations: FrameObservation[] = [];
        const layer = async (dir: string, part: "scene" | "screen"): Promise<void> => {
          mkdirSync(dir, { recursive: true });
          const own = cut && part === "screen";
          const { shots, floor: line, observations } = await draw({ ...s, ...stage, ...device, overlay: own ? screenOverlay(overlay) : overlay,
            __overlayOnly: true, __layerPart: part, __videoCamera: true,
            ...(uiOverview && part === "scene" ? { __uiOverview: true, __cropWidth: fw * windowShare } : {}), beats: s.beats.length, starts, theme: s.theme ?? pitch.theme },
          cut && part === "scene" ? { ...opts, width: cut.width, height: cut.height } : { ...opts, observe: part === "screen" ? observe : [] });
          if (part === "screen") screenObservations = observations;
          shots.forEach((shot, index) => writeFileSync(
            `${dir}/${String(index).padStart(5, "0")}.png`, shot.buf));
          if (part === "screen") floor = line;
        };
        if (needsOverlay && (camera || cut)) { await layer(sceneDir, "scene"); await layer(screenDir, "screen"); }
        else if (needsOverlay) {
          mkdirSync(screenDir, { recursive: true });
          const { shots, floor: line, observations } = await draw({ ...s, ...stage, ...device, overlay, __overlayOnly: true,
            beats: s.beats.length, starts, theme: s.theme ?? pitch.theme }, { ...opts, observe });
          screenObservations = observations;
          floor = line;
          shots.forEach((shot, index) => writeFileSync(
            `${screenDir}/${String(index).padStart(5, "0")}.png`, shot.buf));
        }
        try {
          const frames = (dir: string): string[] => ["-framerate", String(opts.fps), "-i", `${dir}/%05d.png`];
          const shutter = opts.motionBlur ? Math.max(2, Math.min(sub, Math.round(sub * opts.motionBlur.shutter))) : 1;
          // После overlay в FFmpeg 6 конец потока помечен временем последнего кадра.
          // Задаём метки по номеру кадра, чтобы fps дал и ему полный набор подкадров.
          const zoom = camera
            ? (sub > 1 ? `,settb=1/${opts.fps},setpts=N,fps=${opts.fps * sub}` : "")
              + `,${camera}`
              + (sub > 1 ? `,tmix=frames=${shutter},select='eq(mod(n,${sub}),${sub - 1})',setpts=N*${sub},fps=${opts.fps}` : "")
            : "";
          const dynamicWindow = cut && windowNeedsZoom(windowCues, windowShare);
          const windowZoom = dynamicWindow ? windowZoomFilter(windowCues, cursorPath, windowShare) : "1";
          // crop's iw/ih are configured from its first input frame even when scale later
          // changes dimensions. Use the same explicit dimensions as scale on every frame.
          const scaledWidth = cut ? `trunc(${cut.width}*${opts.height / cut.height}*(${windowZoom})/2)*2` : "iw";
          const scaledHeight = cut ? `trunc(${cut.height}*${opts.height / cut.height}*(${windowZoom})/2)*2` : "ih";
          const windowScale = dynamicWindow
            ? `scale=w='${scaledWidth}':h='${scaledHeight}':eval=frame:flags=lanczos`
            : `scale=-2:${opts.height}:flags=lanczos`;
          const window = cut ? `${windowScale},crop=${opts.width}:${opts.height}`
            + `:'${windowFilter(windowCues, cursorPath, windowShare, dynamicWindow ? scaledWidth : "iw")}'`
            + `:'${windowYFilter(windowCues, cursorPath, windowShare, dynamicWindow ? scaledHeight : "ih")}'` : "";
          const context = uiOverview ? overviewWindowExpressions(windowCues, cursorPath, windowShare, s.duration) : null;
          const contextGraph = (input: string, output: string): string => {
            const sw = `trunc(${fw}*${opts.height / fh}*(${context!.z})/2)*2`;
            const sh = `trunc(${opts.height}*(${context!.z})/2)*2`;
            const position = (axis: "x" | "y", size: string, frame: number): string =>
              `if(lte((${size}),${frame}),(${frame}-(${size}))/2,-max(0,min((${size})-${frame},(${context![axis]})*(${size})-${frame}/2)))`;
            return `${input}scale=w='${sw}':h='${sh}':eval=frame:flags=lanczos[ui];`
              + `color=c=${fill}:s=${opts.width}x${opts.height}:r=${opts.fps}:d=${s.duration}[canvas];`
              + `[canvas][ui]overlay=x='${position("x", sw, opts.width)}':y='${position("y", sh, opts.height)}':eval=frame:shortest=1:format=auto${output};`;
          };
          const inputs = needsOverlay && (camera || cut) ? [...frames(sceneDir), ...frames(screenDir)]
            : needsOverlay ? frames(screenDir) : [];
          const videoFilter = context
            ? needsOverlay
              ? ["-filter_complex", `[0:v]${base}[bg];[bg][1:v]overlay=0:0:shortest=1:format=auto[material];`
                + contextGraph("[material]", "[in]") + `[in][2:v]overlay=0:0:shortest=1:format=auto,${fade}[v]`, "-map", "[v]"]
              : ["-filter_complex", `[0:v]${base}[material];` + contextGraph("[material]", "[in]") + `[in]${fade}[v]`, "-map", "[v]"]
            : cut
            ? needsOverlay
              ? ["-filter_complex", `[0:v]${base}[bg];[bg][1:v]overlay=0:0:shortest=1:format=auto,${window}[in];`
                + `[in][2:v]overlay=0:0:shortest=1:format=auto,${fade}[v]`, "-map", "[v]"]
              : ["-vf", `${base},${window},${fade}`]
            : needsOverlay && camera
            ? ["-filter_complex",
              `[0:v]${base}[bg];[bg][1:v]overlay=0:0:shortest=1:format=auto${zoom}[in];`
              + `[in][2:v]overlay=0:0:shortest=1:format=auto,${fade}[v]`, "-map", "[v]"]
            : needsOverlay
              ? ["-filter_complex", `[0:v]${base}[bg];[bg][1:v]overlay=0:0:shortest=1:format=auto,${fade}[v]`, "-map", "[v]"]
              : ["-vf", `${base},${fade}`];
          // В кадрировании предмет лупы переводится в координаты окна: доли исходного кадра — в
          // точки картинки, приведённой к высоте нового кадра, минус левый край окна в момент лупы.
          const wide = cut ? Math.round((fw * opts.height) / fh / 2) * 2 : 0;
          const items: LoupeAt[] = loupes.map((loupe) => {
            const plain = byFractions(loupe);
            if (!cut && !camera) return { loupe, rect: plain, floor };
            const b = loupe.area ?? [loupe.point![0], loupe.point![1], 0, 0];
            const pose = !cut ? perspectivePose(windowCues,loupe.at,cursorPath) : uiOverview ? overviewWindowPose(windowCues, loupe.at, cursorPath, windowShare, s.duration)
              : windowPose(windowCues, loupe.at, cursorPath, windowShare);
            const scaledWide = cut ? Math.round(wide * pose.z / 2) * 2 : opts.width * pose.z;
            const scaledHeight = cut ? Math.round(opts.height * pose.z / 2) * 2 : opts.height * pose.z;
            return {loupe,rect:inWindow(b,pose,scaledWide,scaledHeight),floor};
          });
          const graph = withLoupes(videoFilter, items, opts, sceneTheme);
          notes = geometry(items, opts, cut ? [] : areaPushes(overlay), screenObservations);
          // Частота кадров сегмента — всегда кадра ролика: подкадры размытия идут в `sub` раз чаще, и без
          // явной частоты кодер писал их все, а склейка на частоте ролика растягивала сцену в `sub` раз.
          await ff(["-nostdin", "-y", "-loglevel", "error", "-i", src,
            ...inputs, "-an", ...graph, "-r", String(opts.fps), "-t", String(s.duration),
            "-c:v", "libx264", "-preset", e.preset, "-crf", String(e.crf),
            "-pix_fmt", e.pix, "-g", String(opts.fps * 2), part]);
          renameSync(part, seg);
        } finally {
          rmSync(sceneDir, { recursive: true, force: true });
          rmSync(screenDir, { recursive: true, force: true });
        }
        slot.push({ id: s.id, cached: false, key: key.slice(0, 10), frames, video: true, ...(cut ? { reframe: true } : {}), ...notes });
      } else {
        // Слою композиции отдаются ИЗМЕРЕННЫЕ начала тактов и их число:
        // по ним он разрешает якоря вида `b2` в секунды. Само число тактов
        // передаётся отдельным полем, потому что в сцене под этим именем
        // лежит их содержание, а разрешению нужен только счёт.
        process.stderr.write(msg("build.sceneRender", { at, of, id: s.id, frames }) + "\n");
        let renderer: string | undefined;
        if (reframe) {
          notes = await reframePage(pageMaterial);
        } else {
          const { shots, observations, rects, floor, renderer: drawn, overflow, legible, cuts, unseen, small } = await draw(
            pageMaterial,
            { ...pageFrame, observe, probes: loupeProbes, legible: legibleProbes, cuts: legibleProbes, unseen: unseenProbes, ...(smallProbe ? { small: smallProbe } : {}),
              ...(unsafeProbe ? { unsafe: unsafeProbe } : {}) });
          legibleGot = legible ?? [];
          cutsGot = cuts ?? [];
          unseenGot = unseen ?? [];
          smallGot = small ?? [];
          const items = loupes.map((loupe, li) => ({ loupe, rect: rects[li]!, floor }));
          await encode(shots, part, opts, withLoupes([], items, opts, sceneTheme));
          renameSync(part, seg);
          notes = geometry(items, opts, [...camRects(rects), ...areaPushes()], observations);
          if (drawn) renderer = drawn;
          if (overflow) {
            // Отчёт о переполнении живёт рядом с сегментом, как геометрия: сцена из кэша скажет то же.
            notes = { ...notes, overflow };
          }
        }
        const builtSegment = seg;
        // The published key binds these exact observations to these exact encoded bytes.
        const geometryFile = builtSegment + ".geometry.json";
        writeFileSync(geometryFile, JSON.stringify(notes));
        key = md5(baseKey + md5file(builtSegment) + md5file(geometryFile));
        seg = `${CACHE}/${key}.mp4`;
        renameSync(geometryFile, seg + ".geometry.json");
        renameSync(builtSegment, seg);
        saveSegmentReceipt(receiptFile, key, renderInputs);
        slot.push({ id: s.id, cached: false, key: key.slice(0, 10), frames, ...(reframe ? { reframe: true } : {}),
          ...(renderer ? { renderer } : {}), ...notes, inputs: renderInputs });
      }
      if (s.video && !fromCache) {
        const partial = `${seg}.${process.pid}.part.json`;
        writeFileSync(partial, JSON.stringify(notes));
        renameSync(partial, seg + ".geometry.json");
      }
      // 3. Звук сцены добивается тишиной до длины сегмента. У сцены без
      // речи звук — тишина целиком: дорожка обязана быть у КАЖДОЙ сцены,
      // иначе склейка сдвинет звук всех следующих.
      const padded = `${CACHE}/${key}.wav`;
      if (!existsSync(padded)) {
        if (s.beats.length) {
          const lead = s.speechAt ? `adelay=${Math.round(s.speechAt * 1000)}:all=1,` : "";
          await ff(["-nostdin", "-y", "-loglevel", "error", "-i", joinBeats(s.beats),
            "-af", `${lead}apad=whole_dur=${s.duration}`, "-ar", "48000", "-ac", "1", padded]);
        } else {
          await ff(["-nostdin", "-y", "-loglevel", "error", "-f", "lavfi",
            "-i", "anullsrc=r=48000:cl=mono", "-t", String(s.duration), padded]);
        }
      }
      s.__seg = seg; s.__wav = padded; s.__key = key;
    });
  }

  const tVoice = Date.now();
  // Сцены берутся по порядку, пока их число не больше `sceneJobs()`, а оценка памяти снимков
  // идущих сцен не больше бюджета (40 % памяти машины). Одна сцена идёт всегда, даже крупная.
  const budget = totalmem() * 0.4;
  let next = 0, held = 0, running = 0;
  await new Promise<void>((done, fail) => {
    const pump = (): void => {
      if (next >= jobs.length && running === 0) { done(); return; }
      while (next < jobs.length && running < parallelism && (running === 0 || held + weights[next]! <= budget)) {
        const k = next++, w = weights[k]!;
        held += w; running++;
        jobs[k]!().then(() => { held -= w; running--; pump(); }, fail);
      }
    };
    pump();
  });
  for (const slot of slots) log.push(...slot);
  // Предупреждения по сценам копятся находками общего формата (правило базы, id, сообщение,
  // подсказка) и идут в отчёт вместе с предупреждениями готового файла, а в поток ошибок — сразу.
  const sceneWarnings: Array<Finding & { scene: string }> = [];
  const warn = (scene: string, id: string, message: string): void => {
    sceneWarnings.push({ scene, ...finding(id, message) });
    process.stderr.write(message + "\n");
  };
  for (const f of liveCameraFailed) warn(f.id, "live-camera", msg("build.liveCameraFailed", { id: f.id, why: f.why }));
  // Мелкий текст у цели фокуса называется сразу: на телефоне его не прочтут, а по кадру на
  // большом экране этого не видно.
  for (const e of log) {
    // Наезд сильнее, чем вмещает предмет, и лупа слабее заказанной — мерены по отрисованной
    // странице; lint знает их только по оценке, а в отчёте они лежали без предупреждения.
    for (const c of (e.pushes as Array<{ at: number; scale: number; fits: number }> | undefined) ?? []) {
      warn(String(e.id), "push-crop", msg("build.pushCrop", { id: String(e.id), at: c.at, scale: c.scale, fit: c.fits }));
    }
    for (const o of (e.outside as Array<{ t: number; text: string; side: string }> | undefined) ?? []) {
      // У каше (только в широком кадре) зону задают его полосы: текст уходит под них, а не под
      // кнопки площадки.
      const key = pitch.look?.bars ? "build.safeZoneBars" : "build.safeZone";
      warn(String(e.id), "safe-zone", msg(key, { id: String(e.id), at: o.t, text: o.text, side: o.side }));
    }
    const lines = e.captionLines as { lines: number; text: string } | undefined;
    if (lines) warn(String(e.id), "caption-lines", msg("build.captionLines", { id: String(e.id), lines: lines.lines, text: lines.text }));
    for (const l of (e.loupes as Array<{ at: number; asked: number; scale: number; outside?: string }> | undefined) ?? []) {
      warn(String(e.id), "loupe-scale", msg("build.loupeScale", { id: String(e.id), at: l.at, asked: l.asked, actual: l.scale }));
    }
    for (const l of (e.legibility as Array<{ at: number; target: string; px: number; min: number }> | undefined) ?? []) {
      if (l.px < l.min) warn(String(e.id), "legibility", msg(opts.width > opts.height ? "build.legibleWide" : "build.legible", { id: String(e.id), target: l.target, px: l.px, at: l.at, min: l.min }));
    }
    const small = e.small as { at: number; min: number; lines: Array<{ text: string; px: number }> } | undefined;
    if (small) {
      warn(String(e.id), "small", msg("build.small", { id: String(e.id), min: small.min,
        lines: small.lines.slice(0, 3).map((l) => `«${l.text}» ${l.px} px`).join(", ") }));
    }
    for (const u of (e.unseen as Array<{ at: number; target: string }> | undefined) ?? []) {
      warn(String(e.id), "focus-unseen", msg("build.focusUnseen", { id: String(e.id), target: u.target, at: u.at }));
    }
    for (const c of (e.cut as Array<{ at: number; target: string; text: string[] }> | undefined) ?? []) {
      warn(String(e.id), "cut", msg("build.cut", { id: String(e.id), target: c.target, at: c.at,
        text: `«${c.text.slice(0, 3).join("», «")}»` }));
    }
  }
  const tScenes = Date.now();

  // Куда пришлись фокусы внимания — в отчёт сцены: по ним видно, что фокус
  // сдвинулся вместе с речью, без просмотра кадров.
  for (const entry of log) {
    if (entry.overflow) warn(String(entry.id), "overflow", msg("build.overflow", { id: String(entry.id), px: Number(entry.overflow) }));
    // Пустая полоса в трети кадра и больше у нарисованной сцены — та же мера, что у листа кадров
    // (`frames`), но по готовому сегменту: предупреждение приходит и без листа. Карта трейлера
    // держит пустоту нарочно, у видео кадр — сам материал.
    const drawn = pitch.scenes.find((x) => x.id === entry.id);
    if (drawn?.__seg && !drawn.video && existsSync(drawn.__seg)
      && !specOf(drawn as unknown as { provider: string; kind: string }, (pitch as { providers?: Record<string, string> }).providers ?? {}).trailer) {
      const at = Number((drawn.duration! * 0.6).toFixed(2));
      const raw = execFileSync(FFMPEG, ["-nostdin", "-loglevel", "error", "-ss", String(at), "-i", drawn.__seg, "-frames:v", "1",
        "-vf", "scale=48:64:flags=area,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 20 });
      const share = raw.length === 48 * 64 ? flatShare(raw, 48, 64) : 0;
      if (share >= 0.3) warn(String(entry.id), "empty-area", msg("build.emptyArea", { id: String(entry.id), percent: Math.round(share * 100), at }));
    }
    const sc = pitch.scenes.find((x) => x.id === entry.id);
    if (sc) {
      const captions = sc.captions ?? pitch.captions;
      entry.captions = { style: captions?.style ?? "bar", everywhere: Boolean(captions?.everywhere),
        position: autoPlaces.find(item => item.scene === sc.id)?.position ?? sc.captionsAt ?? captions?.position ?? "bottom" };
    }
    if (sc?.nativePortrait) entry.nativePortrait = true;
    if (sc?.__spotlights) entry.spotlights = sc.__spotlights;
    if (sc?.__autoZoom !== undefined) entry.camera = sc.overlay?.camera?.map((c) => ({ at: Number(c.at.toFixed(3)), area: c.area }));
  }
  if (process.argv.includes("--keys-only")) {
    console.log(JSON.stringify({ keys: log, ...(voiceWarnings.length ? { warnings: grouped(voiceWarnings) } : {}) }, null, 1));
    return;
  }

  // 4. Склейка. Без переходов и сведения звука — прежний путь: видео
  // копированием, речь одной дорожкой. С ними — склейка с переходами и
  // сведение речи, подложки и акцентов по времени ролика.
  // Слои всего ролика (полоса глав, ведущий в круге) накладываются одним
  // проходом поверх склейки; без них склейка и есть готовый файл.
  const filmLayers = Boolean(pitch.progress || pitch.pip || pitch.look);
  // Рабочие файлы склейки названы номером процесса: кэш общий, и две сборки одновременно (два языка,
  // два формата) иначе писали друг другу в один список сегментов и получали чужой или обрезанный ролик.
  const muxed = filmLayers ? `${CACHE}/film-raw-${process.pid}.mp4` : out;
  const sceneFrames = (s: BuiltScene): number => s.__frames!;
  // При сборке одной сцены переходов нет: соседей в склейке нет.
  const useTransitions = !only && taken.some((s, i) => i > 0 && s.transition);
  /** Концы речи тактов сцены: `bN.end` у звука, музыки и ударов — конец речи такта. */
  const speechEnds = (s: BuiltScene): number[] => s.beats.map((b, k) => (s.__starts?.[k] ?? 0) + (b.__spoken ?? 0));
  const tl = timeline(taken.map((s) => ({ frames: sceneFrames(s),
    ...(useTransitions && s.transition ? { transition: s.transition } : {}) })), opts.fps);
  // Где каждая сцена стоит в готовом ролике: начало и конец с учётом перекрытий переходов. По ним
  // ставят музыку, звуки и проверки кадров, не пересчитывая время из кадров и переходов.
  taken.forEach((s, i) => {
    const entry = log.find((e) => e.id === s.id);
    if (entry && s.events) {
      entry.events = eventReceipt(s.eventCues!, s.events);
      entry.contentDuration = s.contentDuration;
    }
    if (entry?.frameObservations) {
      const firstFrame = Math.round(tl.starts[i]! * opts.fps);
      entry.frameObservations = (entry.frameObservations as FrameObservation[]).map(sample => ({
        ...sample, filmFrame: firstFrame + sample.frame, filmTime: (firstFrame + sample.frame) / opts.fps,
      }));
    }
    if (entry) Object.assign(entry, { ...(s.video ? {video:true} : {}), start: Number(tl.starts[i]!.toFixed(3)), end: Number((tl.starts[i]! + sceneFrames(s) / opts.fps).toFixed(3)) });
  });
  const filmSfx: (Sfx & { input?: "wav" | "local" })[] = [];
  const voices: NonNullable<Parameters<typeof mixFilm>[0]["voices"]> = [];
  taken.forEach((s, i) => {
    for (const [index, cue] of (s.eventCues ?? []).entries()) {
      if (!cue.file) continue;
      const { file, gain, from, length, fadeOut } = cue;
      const sound = { file: resolve(SRC, file), gain, from, length, fadeOut, at: tl.starts[i]! + s.events![index]!.start };
      if (cue.speaker) voices.push({ ...sound, scene: s.id, id: cue.id });
      else filmSfx.push({ ...sound, input:"wav" });
    }
    for (const cue of s.sfx ?? []) {
      const local = sfxTime(cue.at, s.events ?? [], { starts: s.__starts ?? [], ends: speechEnds(s) }, s.contentDuration ?? s.duration);
      filmSfx.push({ ...cue, file: resolve(SRC, cue.file), at: tl.starts[i]! + local,
        ...(cue.at.startsWith("@") || (s.events && cue.at.endsWith("%")) ? { input:"local" } : {}) });
    }
    // Звук перехода начинается чуть раньше склейки: свист ведёт в неё.
    if (useTransitions && i > 0 && s.transition?.sound)
      filmSfx.push({ file: resolve(SRC, s.transition.sound), at: Math.max(0, tl.starts[i]! - 0.1) });
  });
  for (const cue of only ? [] : pitch.sfx ?? []) {
    const m = /^m(\d+(?:\.\d+)?)$/.exec(cue.at);
    if (m && !pitch.music?.bpm) {
      console.error(msg("build.sfxTempo", { at: cue.at }));
      process.exit(2);
    }
    const at = m ? musicBeat(Number(m[1]), pitch.music!.bpm!, pitch.music!.offset ?? 0) : Number.parseFloat(cue.at);
    filmSfx.push({ ...cue, file: resolve(SRC, cue.file), at });
  }
  // Смены музыки по сценам: новая подложка или остановка в момент сцены.
  const musicCues: MusicCue[] = [];
  taken.forEach((s, i) => {
    if (!s.music || only) return;
    const at = tl.starts[i]! + anchorSeconds(s.music.at.replace(/s$/i, ""), s.__starts ?? [], s.contentDuration ?? s.duration, speechEnds(s));
    const m = s.music;
    musicCues.push(m.stop ? { at, stop: true, ...(m.fadeOut !== undefined ? { fadeOut: m.fadeOut } : {}) }
      : { ...m, stop: undefined, file: resolve(SRC, m.file!), at });
  });
  // Вспышки и тряска — в секундах ролика; цвет вспышки — из темы своей сцены.
  const flashes: FilmHit[] = [], shakes: FilmHit[] = [], rgbs: FilmHit[] = [];
  taken.forEach((s, i) => {
    // Якорь `m16` — доля музыки номер 16 в секундах ролика: удар ложится в ритм, а не в речь.
    const at = (h: Hit): number => {
      const m = /^m(\d+(?:\.\d+)?)$/.exec(h.at);
      if (!m) return tl.starts[i]! + anchorSeconds(h.at.replace(/s$/i, ""), s.__starts ?? [], s.contentDuration ?? s.duration, speechEnds(s));
      if (!pitch.music?.bpm) {
        console.error(msg("build.sfxTempo", { at: h.at }));
        process.exit(2);
      }
      return musicBeat(Number(m[1]), pitch.music.bpm, pitch.music.offset ?? 0);
    };
    const colour = ffmpegColour(((s.theme ?? pitch.theme) as Record<string, string>)["--tr-flash"]!);
    const inFilm = (h: Hit): boolean => !only || !h.at.startsWith("m");
    for (const h of (s.flash ?? []).filter(inFilm)) flashes.push({ at: at(h), length: h.length ?? FLASH_DEFAULT.length, strength: h.strength ?? FLASH_DEFAULT.strength, colour });
    for (const h of (s.shake ?? []).filter(inFilm)) shakes.push({ at: at(h), length: h.length ?? SHAKE_DEFAULT.length, strength: h.strength ?? SHAKE_DEFAULT.strength });
    for (const h of (s.rgb ?? []).filter(inFilm)) rgbs.push({ at: at(h), length: h.length ?? RGB_DEFAULT.length, strength: h.strength ?? RGB_DEFAULT.strength });
  });
  const hits = flashes.length + shakes.length + rgbs.length > 0;
  let transitionsDone: Awaited<ReturnType<typeof assembleVideo>>["transitions"] = [];
  let audioReport: ReturnType<typeof mixFilm> | undefined;
  const video = CACHE + "/film-video-" + process.pid + ".mp4";
  if (useTransitions || taken.some(scene => scene.look)) {
    // Переход общим элементом: кадр конца первой сцены и начала второй — с предметом и
    // без него, и место предмета в каждой. Рисуются по одному кадру теми же страницами.
    const morphs = new Map<string, MorphInput>();
    const transitionFrame = (scene: BuiltScene, at: number, element: string, file?: string, hide = false, outgoing = false) => {
      const hideCaptions = outgoing && scene.__spoken !== undefined && at >= scene.__spoken;
      return savePageFrame(scene.__render!, { ...stageFrame(pitch, scene, opts), at, morphTarget: element, hideCaptions,
        ...(hide ? { hide: element } : {}), probes: [{ t: at, anchor: { target: element } }] }, { ...opts, at, hideCaptions }, file);
    };
    for (let i = 1; i < taken.length; i++) {
      const s = taken[i]!, prev = taken[i - 1]!, t = s.transition;
      if (t?.kind !== MORPH) continue;
      if (!prev.__render || !s.__render) {
        console.error(msg("build.morphVideo", { id: s.id }));
        process.exit(2);
      }
      const k = transitionFrames(t, opts.fps);
      const shot = async (scene: BuiltScene, at: number, hide: boolean, name: string): Promise<{ file: string; rect: MorphInput["ra"] }> => {
        const file = `${CACHE}/morph-${prev.__key}-${s.__key}-${name}.png`;
        const r = await transitionFrame(scene, at, t.element!, file, hide, scene === prev);
        return { file, rect: r.rects[0]! };
      };
      const tA = (sceneFrames(prev) - k) / opts.fps, tB = (k - 1) / opts.fps;
      try {
        const aBg = await shot(prev, tA, true, "abg"), aFull = await shot(prev, tA, false, "af");
        const bBg = await shot(s, tB, true, "bbg"), bFull = await shot(s, tB, false, "bf");
        morphs.set(s.id, { aBg: aBg.file, bBg: bBg.file, aFull: aFull.file, bFull: bFull.file, ra: aFull.rect, rb: bFull.rect });
      } catch (e) {
        console.error(msg("build.morphElement", { id: s.id, element: t.element!, why: (e as Error).message.split("\n")[0]! }));
        process.exit(2);
      }
    }
    // Пролёт в предмет: точка пролёта — центр предмета в первом кадре перехода; у маски — весь
    // его прямоугольник, из которого растёт окно.
    for (let i = 1; i < taken.length; i++) {
      const s = taken[i]!, prev = taken[i - 1]!, t = s.transition;
      if (!t || !AIMED.includes(t.kind) || !t.element || t.at) continue;
      if (!prev.__render) {
        console.error(msg("build.morphVideo", { id: s.id }));
        process.exit(2);
      }
      const at = (sceneFrames(prev) - transitionFrames(t, opts.fps)) / opts.fps;
      try {
        const r = await transitionFrame(prev, at, t.element);
        const box = r.rects[0]!;
        const clamp = (v: number): number => Math.min(1, Math.max(0, v));
        s.transition = { ...t, at: [clamp((box.left + box.width / 2) / opts.width), clamp((box.top + box.height / 2) / opts.height)],
          ...(t.kind === MASK ? { area: [clamp(box.left / opts.width), clamp(box.top / opts.height), clamp(box.width / opts.width), clamp(box.height / opts.height)] as [number, number, number, number] } : {}) };
      } catch (e) {
        console.error(msg("build.zoomElement", { id: s.id, element: t.element, why: (e as Error).message.split("\n")[0]! }));
        process.exit(2);
      }
    }
    ({ transitions: transitionsDone } = await assembleVideo({ out: video, cache: CACHE, self: SELF,
      scenes: taken.map((s) => ({ id: s.id, seg: s.__seg!, frames: sceneFrames(s),
        ...(useTransitions && s.transition ? { transition: s.transition } : {}), ...(morphs.has(s.id) ? { morph: morphs.get(s.id)! } : {}),
        ...(s.look ? { look: s.look } : {}),
        theme: (s.theme ?? pitch.theme) as Record<string, string> })),
      enc: { fps: opts.fps, width: opts.width, height: opts.height, crf: opts.encode!.crf,
        preset: opts.encode!.preset, pix: opts.encode!.pix } }));
  } else {
    await assembleVideo({ out: video, cache: CACHE, self: SELF,
      scenes: taken.map((s) => ({ id: s.id, seg: s.__seg!, frames: sceneFrames(s) })),
      enc: { ...opts, ...opts.encode! } });
  }
  if (hits) {
    // Удары — одним проходом поверх склейки: вспышка и тряска одинаковы на слайде и на клипе.
    const hit = `${CACHE}/film-hits-${process.pid}.mp4`;
    execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", video, "-filter_complex",
      hitsFilter({ flashes, shakes, rgbs, width: opts.width, height: opts.height, fps: opts.fps }), "-map", "[v]",
      "-c:v", "libx264", "-preset", opts.encode!.preset, "-crf", String(opts.encode!.crf), "-pix_fmt", opts.encode!.pix,
      "-g", String(opts.fps * 2), "-r", String(opts.fps), hit]);
    renameSync(hit, video);
  }
  let muxLog = "";
  if (pitch.audio) {
    const mixed = `${CACHE}/film-mix-${process.pid}.wav`;
    audioReport = mixFilm({ total: tl.total, out: mixed, musicDir: SRC,
      speech: taken.map((s, i) => ({ wav: s.__wav!, at: tl.starts[i]! })),
      beats: taken.flatMap((s, i) => s.beats.map((b, k) => ({ wav: b.__wav!,
        start: tl.starts[i]! + (s.__starts?.[k] ?? 0), end: tl.starts[i]! + (s.__starts?.[k] ?? 0) + (b.__spoken ?? 0) }))),
      ...(pitch.music ? { music: { ...pitch.music, file: resolve(SRC, pitch.music.file) } } : {}),
      ...(musicCues.length ? { musicCues } : {}),
      voices, sfx: filmSfx,
      // Итог нормируется к цели ролика, по умолчанию −14 LUFS — и с подложкой, и одной речью.
      loudness: pitch.loudness ?? -14 });
    muxLog = muxVideo(video, mixed, muxed, opts.encode!.audio);
  }
  const filmScenes: FilmScene[] = taken.map((s, i) => ({ duration: s.duration, at: tl.starts[i]!,
    captions: s.events?.flatMap(event => event.caption ?? []),
    beats: s.beats.map((b) => ({ text: b.text, spoken: b.__spoken ?? 0 })),
    starts: s.__starts ?? [], ...(s.chapter ? { chapter: s.chapter } : {}),
    ...(s.theme ? { theme: s.theme as Record<string, string> } : {}) }));
  let chapters: Array<{ name: string; start: number; end: number }> = [];
  if (filmLayers) {
    ({ chapters } = await filmPass({ input: pitch.audio ? muxed : video, output: out, cache: CACHE, srcDir: SRC,
      scenes: filmScenes, total: tl.total, theme: pitch.theme!,
      frame: { width: opts.width, height: opts.height, fps: opts.fps }, encode: opts.encode!,
      ...(pitch.progress ? { progress: pitch.progress } : {}), ...(pitch.pip ? { pip: pitch.pip } : {}),
      ...(pitch.look ? { look: pitch.look } : {}), ...(pitch.safe ? { safe: pitch.safe } : {}),
      // Наезды во времени ролика: ведущий в круге уменьшается, пока камера приближает кадр.
      pushes: taken.flatMap((s, i) => (s.overlay?.camera ?? []).filter((c) => c.scale !== 1).map((c) => ({
        from: tl.starts[i]! + c.at, to: tl.starts[i]! + c.at + (c.move ?? 0.9) + c.hold + (c.keep ? 0 : c.return ?? 0.9) }))) }));
  }
  // Ролик без звуковой дорожки: звук снимается с готового файла копированием видеопотока, без
  // перекодирования — речь по-прежнему задаёт длительности сцен, в файл она не идёт.
  if (pitch.audio === false) {
    const silent = `${CACHE}/film-silent-${process.pid}.mp4`;
    execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", filmLayers ? out : video, "-map", "0:v", "-map_metadata", "0", "-c", "copy", "-an", "-movflags", "+faststart", silent]);
    renameSync(silent, out);
  }
  let encodedAudio: ReturnType<typeof ensureEncodedPeak> | undefined;
  if (pitch.audio !== false) {
    try { encodedAudio = ensureEncodedPeak(out, opts.encode!.audio); }
    catch (error) {
      if (error instanceof EncodedPeakError)
        throw new Error(msg("build.encodedPeakExceeded", { measured: error.measured ?? "unknown", limit: error.limit }));
      throw error;
    }
  }
  const srt = pitch.captions?.srt && filmScenes.some(scene => scene.beats.length || scene.captions?.length)
    ? writeSrt(out, filmScenes, subMax) : undefined;
  // Главы есть у всякого ролика с частями, а не только с полосой хода: они же — оглавление
  // для плеера страницы (`agentic-screencast web` подключает этот файл дорожкой).
  if (!chapters.length) chapters = chaptersOf(filmScenes);
  const chaptersFile = writeChapters(out, chapters);
  const expectedPartNames = pitch.authoredParts === undefined ? undefined
    : only ? (taken[0]?.chapter ? [taken[0].chapter] : []) : pitch.authoredParts;
  const audit = auditFilm({ file: out, expectedFrames: Math.round(tl.total * opts.fps), fps: opts.fps,
    audio: pitch.audio !== false, ...(chaptersFile ? { chaptersFile } : {}),
    ...(expectedPartNames ? { expectedPartNames } : {}), reportedChapters: chapters });

  // Контрольные кадры: моменты, названные сценой, снимаются из готового ролика в каталог рядом
  // с ним. Файлы перечисляются в отчёте. Каталог каждый раз собирается заново,
  // чтобы в нём не оставалось кадров прежней редакции сценария.
  const stillsDir = `${out.replace(/\.[^./]+$/, "")}.stills`;
  // Предпросмотр одной сцены (`--only`) кадров не снимает и прежних не трогает: его ролик —
  // одна сцена со своим отсчётом времени, а каталог принадлежит полной сборке.
  // A full public export always renders into an empty staging directory.
  // Keep the sampled frame for checks. The public time is the requested event, rounded for display.
  const stills: Array<{ local: number; entry: { scene: string; moment: string; time: number; note?: string; file: string } }> = [];
  if (!only) taken.forEach((s, i) => {
    for (const st of s.stills ?? []) {
      const starts = s.__starts ?? [];
      const ends = s.beats.map((b, k) => (starts[k] ?? 0) + (b.__spoken ?? 0));
      // Шаг `every` — кадр каждые столько секунд сцены: между названными моментами тоже что-то
      // происходит, и смена страницы посреди плана видна только в такой выборке.
      const local = st.every !== undefined ? stillSteps(st.every, s.duration!, opts.fps)
        : [stillTime(st, { starts, ends, duration: s.duration!, freezeAt: s.freezeAt, speed: s.speed }, opts.fps)];
      for (const at of local) {
        const time = Number((tl.starts[i]! + at).toFixed(3));
        const moment = st.every !== undefined ? `${at.toFixed(2)}s` : st.at;
        mkdirSync(stillsDir, { recursive: true });
        const file = resolve(stillsDir, stillName(stills.length, s.id, { ...st, at: moment }));
        const frame = eventFrame(at, starts, sceneFrames(s), opts.fps);
        const seek = filmFrameSeek(tl.starts[i]!, frame, opts.fps);
        execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(seek), "-i", out, "-frames:v", "1", file]);
        stills.push({ local: frame / opts.fps, entry: { scene: s.id, moment, time, ...(st.note ? { note: st.note } : {}), file } });
      }
    }
  });
  if (stills.length) process.stderr.write(msg("build.stills", { count: stills.length, path: stillsDir }) + "\n");

  // Отметки живых дублей во времени ролика: в файле отметок они — секунды клипа, а замедление
  // и остановки сдвигают их в сцене. Автор сверяет по ним фокусы и контрольные кадры.
  const takeMarks = taken.flatMap((s, i) => {
    const m = s.video ? trimMarks(captures.get(s), s.trim)?.marks : undefined;
    return Object.entries(m ?? {}).flatMap(([name, clip]) => {
      const local = visibleMarkSecond(s, clip, sceneFrames(s) / opts.fps);
      if (local === undefined) return [];
      return [{ scene: s.id, mark: `@${name}`, clip, local, film: Number((tl.starts[i]! + local).toFixed(3)) }];
    });
  });

  // Готовый ролик по сценам: то, что видно только в кадрах, — неподвижный отрезок, мигание,
  // действие без речи, контрольный кадр на затухании, тёмный первый кадр ленты.
  if (!only) {
    const W = 32, H = 18, size = W * H;
    const grayFrames = (file: string): Buffer[] => {
      const raw = execFileSync(FFMPEG, ["-nostdin", "-loglevel", "error", "-i", file, "-vf", `fps=${opts.fps},scale=${W}:${H}:flags=area,format=gray`,
        "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
      return Array.from({ length: Math.floor(raw.length / size) }, (_, k) => raw.subarray(k * size, (k + 1) * size));
    };
    const meanDiff = (a: Buffer, b: Buffer): number => { let d = 0; for (let k = 0; k < size; k++) d += Math.abs(a[k]! - b[k]!); return d / size; };
    const mean = (a: Buffer): number => a.reduce((t, v) => t + v, 0) / size;
    taken.forEach((s) => {
      if (!s.__seg || !existsSync(s.__seg)) return;
      const frames = grayFrames(s.__seg);
      const trailer = !s.video && specOf(s as unknown as { provider: string; kind: string }, (pitch as { providers?: Record<string, string> }).providers ?? {}).trailer;
      // Почти неподвижный отрезок: кадры три секунды подряд не отличаются друг от друга.
      let run = 0, runFrom = 0, reported = false;
      for (let k = 1; k < frames.length && !trailer && !reported; k++) {
        if (meanDiff(frames[k]!, frames[k - 1]!) < 0.15) { if (!run) runFrom = (k - 1) / opts.fps; run++; } else run = 0;
        if (run / opts.fps >= 3) {
          warn(s.id, "still-stretch", msg("build.stillStretch", { id: s.id, from: runFrom.toFixed(1), seconds: 3 }));
          reported = true;
        }
      }
      // Мигание (как вспышку считает WCAG 2.3.1): пара противоположных перепадов яркости на десятую
      // долю шкалы и больше; больше трёх таких пар за секунду — семь перепадов с чередованием знака.
      const lum = frames.map(mean);
      const turns: number[] = [];
      let sign = 0;
      for (let k = 1; k < lum.length; k++) {
        const d = lum[k]! - lum[k - 1]!;
        if (Math.abs(d) < 25) continue;
        if (Math.sign(d) !== sign) { turns.push(k / opts.fps); sign = Math.sign(d); }
      }
      for (let k = 0; k + 6 < turns.length; k++) {
        if (turns[k + 6]! - turns[k]! <= 1) {
          warn(s.id, "flashing", msg("build.flashing", { id: s.id, at: turns[k]!.toFixed(1) }));
          break;
        }
      }
      // Действие без речи: клики дубля позже чем через секунду после конца речи сцены.
      if (s.video && s.beats.length) {
        const clicks = trimMarks(captures.get(s), s.trim)?.clicks ?? [];
        const said = Math.max(speechEnds(s).at(-1) ?? 0, ...(s.events ?? []).map(e => e.levels && e.speaker ? e.end : 0));
        const late = clicks.map((c) => (s.speed?.length ? filmTimeOf(s.speed, c.t) : c.t)).filter((t) => t > said + 1 && t < s.duration);
        if (late.length) warn(s.id, "silent-action", msg("build.silentAction", { id: s.id, count: late.length, at: late[0]!.toFixed(1), said: said.toFixed(1) }));
      }
    });
    // Контрольный кадр на затухании края сцены: на нём не видно того, ради чего он назван.
    for (const { local, entry: st } of stills) {
      const i = taken.findIndex((x) => x.id === st.scene);
      const s = taken[i]!, dur = sceneFrames(s) / opts.fps;
      const f = (s.effects as { fade?: { in?: number; out?: number } } | undefined)?.fade;
      const fin = f?.in ?? 0.3, fout = f?.out ?? 0.3;
      if ((fin > 0 && local < fin) || (fout > 0 && local > dur - fout)) {
        warn(st.scene, "still-in-fade", msg("build.stillInFade", { id: st.scene, moment: st.moment, time: st.time.toFixed(2) }));
        continue;
      }
      // Переход на стыке тоже прячет то, ради чего кадр назван: сцены смешаны или залиты светом.
      // Перекрытие — на всю длину перехода; переход на стыке берёт свою часть кадров у каждой сцены.
      const edge = (t: Transition | undefined, side: "in" | "out"): number => {
        if (!useTransitions || !t) return 0;
        const k = transitionFrames(t, opts.fps);
        return (isJoint(t.kind) ? (side === "out" ? k - Math.floor(k / 2) : Math.floor(k / 2)) : k) / opts.fps;
      };
      const tin = i > 0 ? edge(s.transition, "in") : 0, tout = edge(taken[i + 1]?.transition, "out");
      if ((tin > 0 && local < tin) || (tout > 0 && local > dur - tout)) {
        warn(st.scene, "still-in-fade", msg("build.stillInTransition", { id: st.scene, moment: st.moment, time: st.time.toFixed(2) }));
      }
    }
    // Заметка контрольного кадра, цитирующая текст в «кавычках», сверяется с текстом, видимым в
    // кадре в этот момент (страница и слой). Агент принимал кадр по своей заметке, не глядя на
    // картинку (замер базы); цитата — та часть заметки, которую можно проверить машиной.
    for (const { local, entry: st } of stills) {
      const quotes = [...(st.note ?? "").matchAll(/«([^»]+)»|“([^”]+)”|"([^"]+)"/gu)].map((m) => (m[1] ?? m[2] ?? m[3])!.trim()).filter(Boolean);
      if (!quotes.length) continue;
      const i = taken.findIndex((x) => x.id === st.scene);
      const s = taken[i]!, scene = s.__render ?? s.__layer;
      if (!scene) continue;
      const { text = "" } = await renderScene(scene, { ...opts, at: local, readText: local });
      // Пробелы не сравниваются: буквы, которые въезжают по одной, лежат в отдельных узлах, и
      // прочитанный кадр разбивает слово на буквы через пробел.
      const norm = (x: string): string => x.toLowerCase().replace(/\s+/gu, "");
      const missing = quotes.filter((q) => !norm(text).includes(norm(q)));
      if (missing.length) warn(st.scene, "still-note", msg("build.stillNote", { id: st.scene, moment: st.moment, quote: missing.join("», «") }));
    }
    // Лента: первый кадр — превью и начало петли, тёмный кадр там выглядит мёртвым.
    if ((pitch as { feed?: boolean }).feed) {
      const first = execFileSync(FFMPEG, ["-nostdin", "-loglevel", "error", "-i", out, "-frames:v", "1",
        "-vf", `scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"]);
      if (first.length === size && mean(first) < 25) warn(taken[0]!.id, "loop-start", msg("build.loopStart", { id: taken[0]!.id }));
    }
  }

  // Индекс MP4 в начале файла: плеер страницы начинает показ до конца загрузки. Все шаги пишут
  // его так; проверка стоит за тем, чтобы новый шаг этого не потерял.
  const atoms = topAtoms(out);
  const fastStart = atoms.indexOf("moov") >= 0 && atoms.indexOf("moov") < atoms.indexOf("mdat");
  const fileWarnings = [
    ...(fastStart ? [] : [finding("faststart", msg("build.faststart", { atoms: atoms.join(" ") }))]),
    ...muxLog.split("\n").filter((l) => /Non-monoton|DTS|Invalid/.test(l)).map((l) => finding("mux", l)),
    ...audit.issues.map((issue) => finding("audit", msg("build.auditIssue", { code: issue.code,
      details: Object.entries(issue.details).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(", ") }))),
  ];
  for (const warning of fileWarnings) process.stderr.write(warning.message + "\n");
  const warnings = [...voiceWarnings, ...sceneWarnings, ...fileWarnings];
  const finalAudioReport = audioReport ? { ...audioReport,
    ...(audioReport.loudness && encodedAudio
      ? { loudness: { ...audioReport.loudness, measured: encodedAudio.integrated } } : {}),
    ...(encodedAudio ? { encoded: encodedAudio } : {}) }
    : encodedAudio ? { encoded: encodedAudio } : undefined;
  // Человеческая строка — в поток ошибок, отчёт — в стандартный вывод:
  // разбирающему нужен чистый JSON, а человеку одна строка вместо того,
  // чтобы искать длительность и путь в двух экранах вывода.
  if (!targets) process.stderr.write(msg("build.done", {
    out, secs: dur(out).toFixed(1), w: audit.measured.video?.width ?? opts.width, h: audit.measured.video?.height ?? opts.height, fps: opts.fps,
    scenes: taken.length }) + "\n");
  // Отчёт — ещё и файлом рядом с роликом (`<ролик>.report.json`): поток вывода прочитан
  // один раз, а по файлу сцены, их начала и контрольные кадры сверяют и через час.
  const reportFile = `${out.replace(/\.[^./]+$/, "")}.report.json`;
  // Язык собранного ролика: вариант, выбранный `--lang`, иначе язык шапки. По нему `web` ставит
  // язык дорожки глав.
  const outputHash = createHash('md5');
  for await (const chunk of createReadStream(out)) outputHash.update(chunk);
  const focusFailures: string[] = [];
  for (const [id,plan] of Object.entries(phases)){
    const row=log.find(entry=>entry.id===id);
    const observed=(row?.frameObservations??[]) as FrameObservation[];
    for(const issue of directionFailures(plan,observed,opts.fps))focusFailures.push(id+": "+issue);
  }
  const confirmedInExport = (sample: FrameObservation & { filmFrame: number }, probe: PixelProbe, count = 1) => {
    if (probe.on === probe.off) return false;
    const video = audit.measured.video;
    const sx = (video?.width ?? opts.width) / sample.capture.width;
    const sy = (video?.height ?? opts.height) / sample.capture.height;
    const crop = [probe.width*sx, probe.height*sy, probe.x*sx, probe.y*sy].map(Math.round).join(":");
    const on = Buffer.from(probe.on, "base64"), off = Buffer.from(probe.off, "base64");
    const rgb = execFileSync(FFMPEG, ["-nostdin", "-v", "error", "-ss", String(sample.filmFrame / opts.fps), "-i", out,
      "-frames:v", String(count), "-vf", "format=rgb24,crop=" + crop + ",scale=32:16:flags=area",
      "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"], { maxBuffer: Math.max(1 << 20, on.length * count) });
    if (rgb.length !== count * on.length) return false;
    for (let frame = 0; frame < count; frame++) {
      let enabledError = 0, disabledError = 0, signal = 0;
      for (let i = 0; i < on.length; i++) {
        const delta = Math.abs(on[i]! - off[i]!);
        if (delta < 8) continue;
        const value = rgb[frame * on.length + i]!;
        signal += delta;
        enabledError += Math.abs(on[i]! - value);
        disabledError += Math.abs(off[i]! - value);
      }
      if (!signal || enabledError >= disabledError || enabledError > signal * 0.6) return false;
    }
    return true;
  };
  const beatEvidence = (scene: BuiltScene, beat: number) => {
    const cue = scene.beats[beat]?.focus;
    const row = log.find(entry => entry.id === scene.id);
    const samples = ((row?.frameObservations ?? []) as Array<FrameObservation & {filmFrame: number}>).filter(sample => sample.beat === beat);
    const reasons = new Set<string>();
    const moment = scene.beats[beat]?.moment;
    if (moment && !scene.video && (!samples.length || samples.some(sample => sample.moment !== moment))) {
      reasons.add("speech-moment-not-observed");
    }
    if (!cue) {
      if (reasons.size) focusFailures.push(scene.id + "/b" + (beat + 1) + ": speech-moment-not-observed");
      return { status: reasons.size ? "failed" : moment && !scene.video ? "verified" : "not-requested",
        frames: samples.map(sample => sample.filmFrame) };
    }
    if (!samples.length || (cue.hold && samples.length < 2)) reasons.add("insufficient-samples");
    for (const [index, sample] of samples.entries()) {
      if (sample.holdMoved) reasons.add("hold-moved");
      for (const failure of sample.holdFailures ?? []) reasons.add(failure.reason);
      const failure = appliedFocusFailure(cue, sample);
      const probe = sample.focusProbe;
      if (failure || !probe) {
        reasons.add(failure ?? "target-not-observed"); continue;
      }
      // Joint holds own every frame from the first to the last. Decode each interval once per object.
      const next = samples[index + 1];
      const count = cue.alsoVisible?.length && next ? next.filmFrame - sample.filmFrame : 1;
      if (!confirmedInExport(sample, probe, count)) reasons.add("focus-not-confirmed-in-export");
      for (const target of cue.alsoVisible ?? []) {
        const companion = sample.companionProbes?.find(item => item.target === target);
        if (!companion || !confirmedInExport(sample, companion, count)) reasons.add("companion-not-confirmed-in-export: " + target);
      }
    }
    if (reasons.size) focusFailures.push(scene.id + "/b" + (beat + 1) + ": " + [...reasons].join(", "));
    return { status: reasons.size ? "failed" : "verified", target: cue.target, expression: cue.expression,
      ...(cue.alsoVisible && !reasons.size ? { alsoVisible: samples[0]!.alsoVisible } : {}),
      frames: samples.map(s => s.filmFrame), reasons: [...reasons] };
  };
  const outputMd5 = outputHash.digest("hex");
  const storySha256 = arg("story-sha256", "") || undefined;
  const sourcePath = arg("source-path", "");
  if (sourcePath && createHash("sha256").update(readFileSync(sourcePath)).digest("hex") !== storySha256) throw new Error("Story changed during build.");
  // Successful compilation on the actual timeline supersedes that scene's
  // predicted collision. All other authoring findings keep their own disposition.
  const sourceNotices=JSON.parse(arg("source-notices","[]")).filter((item:Finding & {scene?:string})=>
    item.id!=="spotlight-collision"||!taken.some(scene=>scene.id===item.scene&&scene.__spotlights?.length));
  const report = JSON.stringify({
    narration, codeStyle: process.argv.includes("--code-style"),
    sourceInputs: JSON.parse(arg("source-inputs", "[]")), storySha256, contract: "scene-beats/1", out, report: reportFile, outputMd5,
    format: pitch.format ?? "landscape", ...(filmLang ? { lang: filmLang } : {}),
    scenes: log.map(row => ({ ...row,
      frameObservations: (row.frameObservations as FrameObservation[] | undefined)?.map(({ focusProbe: _probe, companionProbes: _companions, ...sample }) => sample) })), ...(only ? { only } : {}),
    ...(Object.keys(phases).length?{measuredDirections:phases}:{}),
    ...(measuredFocus.length ? { measuredFocus } : {}),
    segments: taken.map((s) => ({ id: s.id, seg: s.__seg, md5: md5file(s.__seg!) })),
    // Начала тактов от начала ролика: по ним сверяются субтитры и всё, что
    // привязано к речи, без повторного измерения звука.
    beats: filmScenes.flatMap((fs, i) => fs.beats.map((b, k) => ({ scene: taken[i]!.id, index: k, moment: taken[i]!.beats[k]?.moment, text: b.text, speech: taken[i]!.beats[k]?.__speech,
      ...(narration === "spoken" ? {narration: measureNarration(out, taken[i]!.beats[k]!.__wav!, fs.at! + (fs.starts[k] ?? 0), b.spoken,
        voicedBy(taken[i]!.beats[k]!.__wav!) === msg("build.unknownVoice") ? "" : voicedBy(taken[i]!.beats[k]!.__wav!))} : {}),
      localStart: fs.starts[k], measuredDuration: b.spoken, observation: beatEvidence(taken[i]!, k), audioKey: taken[i]!.beats[k]?.__key,
      start: Number((fs.at! + (fs.starts[k] ?? 0)).toFixed(3)), spoken: Number(b.spoken.toFixed(3)) }))),
    ...(transitionsDone.length ? { transitions: transitionsDone } : {}),
    ...(finalAudioReport ? { audio: finalAudioReport } : {}),
    ...(hits ? { hits: { flash: flashes.map((h) => Number(h.at.toFixed(3))), shake: shakes.map((h) => Number(h.at.toFixed(3))),
      rgb: rgbs.map((h) => Number(h.at.toFixed(3))) } } : {}),
    ...(srt ? { srt, srtSha256: createHash("sha256").update(readFileSync(srt)).digest("hex") } : {}),
    ...(chapters.length ? { chapters, chaptersFile } : {}),
    ...(stills.length ? { stills: stills.map(still => still.entry) } : {}), ...(takeMarks.length ? { marks: takeMarks } : {}),
    ...(autoPlaces.length ? { captionPlaces: autoPlaces } : {}),
    // Сборка горизонтального сценария в другом формате: из какого кадра вырезаны страницы
    // и клипы и что сборка не нарисовала из вида плёнки.
    ...(pitch.reframe ? { reframe: { from: pitch.reframe } } : {}), ...(pitch.lookNote ? { look: pitch.lookNote } : {}),
    // Темп, от которого считались доли: названный автором или найденный в файле.
    ...(tempo ? { tempo } : {}),
    duration: dur(out), audit, layout, warnings: [...sourceNotices, ...warnings],
    // Где ушло время сборки, секунды: озвучка и расписание сцен (по порядку), кадры и сегменты
    // сцен (одновременно, `jobs` штук), склейка, звук и проход ролика.
    timing: { jobs: Math.min(sceneJobs(), Math.max(1, jobs.length)), plan: Number(((tVoice - t0) / 1000).toFixed(1)), scenes: Number(((tScenes - tVoice) / 1000).toFixed(1)),
      finish: Number(((Date.now() - tScenes) / 1000).toFixed(1)) },
  }, null, 1);
  if (!targets) writeFileSync(reportFile, report + "\n");
  if (targets) {
    const data = JSON.parse(report);
    const result = await finishFilm(sourcePath,out,data,TMP,JSON.parse(arg("accepted","[]")),focusFailures);
    const verified = data.beats.filter((b:{observation:{status:string}}) => b.observation.status === "verified").length;
    if (result.status === "blocked") {
      process.exitCode = 2;
      console.log(JSON.stringify({status:"blocked",problems:"problems" in result ? result.problems : [],
        ...(process.argv.includes("--details") ? {details:data} : {})}));
      return;
    }
    data.verified = verified;
    await targets.publish(data,result);
    console.log(process.argv.includes("--details") ? JSON.stringify(data,null,1) : JSON.stringify(result));
    return;
  }
  if (process.argv.includes("--summary")) {
    const data = JSON.parse(report);
    console.log(JSON.stringify({contract: data.contract, report: reportFile, storySha256, outputMd5,
      scenes: log.length, beats: data.beats.length, verified: data.beats.filter((b: {observation: {status: string}}) => b.observation.status === "verified").length,
      failures: focusFailures, audit: audit.issues, warnings: warnings.map(warning => warning.id) }));
  } else console.log(report);
  if (focusFailures.length) throw new Error("Beat focus validation failed: " + focusFailures.join("; "));
}

// Отказ сборки — одной строкой со смыслом, а не стеком Node: автор сценария читает её, чтобы
// исправить сценарий, и стек ему ничего не говорит. Стек нужен тому, кто чинит инструмент, —
// он печатается с AGENTIC_SCREENCAST_DEBUG=1.
try {
  await main();
} catch (e) {
  const err = e as Error & { stderr?: Buffer | string };
  if (process.env.AGENTIC_SCREENCAST_DEBUG === "1") throw e;
  // У отказа ffmpeg смысл — в его собственном выводе, а не в строке команды.
  const tool = err.stderr ? String(err.stderr).trim().split("\n").filter(Boolean).slice(-2).join("; ") : "";
  const said = (err.message ?? "").startsWith("Command failed") ? `a tool the build runs failed${tool ? `: ${tool}` : ""}`
    : `${err.message ?? String(e)}${tool ? ` (${tool})` : ""}`;
  console.error(msg("build.failed", { said }));
  process.exit(1);
}
