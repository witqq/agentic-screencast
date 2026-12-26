#!/usr/bin/env node
// Ядро рендера: страница композиции → кадры → сегмент видео.
// Детерминировано по построению: время подаётся явно, реального времени
// в кадре нет.
//
// Запуск:
//   render.js --scene scene.json --out seg.mp4
//   render.js --scene scene.json --frames-only --hash   (хеши кадров)
//   render.js --scene scene.json --frames-only --at 1.2 (одиночный кадр)
import { chromium, type Browser, type BrowserContext } from "playwright";
import { appliedFocusFailure, observeIslands, observePage } from "./frame-observation.js";
import type { RenderInput } from "./render-inputs.js";
import { motionSampleTimes, mountScenePage, sceneClip, seekScenePage, sampleObjects, type SampleObject } from "./scene-browser.js";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { msg } from "./msg.js";
import { durationFrames } from "./assemble.js";
import { screenOverlay } from "./frame-composition.js";
import type { SceneOverlay } from "./overlay.js";

const require = createRequire(import.meta.url);
const FFMPEG = require("ffmpeg-static");

const args: Record<string, string | boolean> = Object.fromEntries(
  process.argv.slice(2).flatMap((a, i, arr): Array<[string, string | boolean]> =>
    a.startsWith("--") ? [[a.slice(2), arr[i + 1]?.startsWith("--") ?? true ? true : arr[i + 1]!]] : [],
  ),
);

// Умолчание кадра — 1920×1080, но это именно УМОЛЧАНИЕ: размер, темп
// и качество объявляет ролик, и вертикальный ролик на тридцати кадрах
// делается его шапкой, а не правкой инструмента.
//
// Почему умолчание такое. Причина не в «сделать покрасивее»:
// снимок интерфейса показывается увеличенным, чтобы подписи в 10–12
// пикселей читались, и при кадре в 1280 пикселей в него влезало 700–800
// пикселей ширины страницы — макет приложения обрезался посреди слова.
// Требования «текст крупнее шестнадцати пикселей» и «виден весь макет»
// вместе выполнимы только при большем числе пикселей в кадре.
/** Как кодировать сегмент: качество, предустановка, формат пикселей. */
export interface EncodeOpts {
  crf: number;
  preset: string;
  pix: string;
  /** битрейт звука в готовом файле */
  audio: string;
}

export const ENCODE: EncodeOpts = { crf: 18, preset: "veryfast", pix: "yuv420p", audio: "192k" };

export interface RenderOpts {
  fps: number;
  width: number;
  height: number;
  scale: number;
  /** параметры кодирования; умолчание — ENCODE */
  encode?: EncodeOpts;
  /** одиночный кадр в этот момент вместо всей сцены */
  at?: number;
  /** заморозить время на этом значении, каким бы ни был номер кадра */
  freeze?: number;
  /**
   * Размытие движения: кадр, на котором камера едет, собирается из `samples`
   * подкадров внутри выдержки `shutter` (доля интервала кадра). Кадры
   * удержания остаются одиночными и побайтово прежними.
   */
  motionBlur?: { samples: number; shutter: number };
  /**
   * Окно кадрирования шириной в точках страницы: вместо всего вьюпорта снимается
   * полоса во всю высоту у цели фокуса (`__stage.focusX`). Так горизонтальная
   * страница даёт вертикальный кадр в полном разрешении: вьюпорт — её кадр,
   * `scale` — во сколько раз высота нового кадра больше.
   */
  crop?: { width: number; overview?: boolean };
  /** Измерить видимый материал на каждом кадре для экранного прохода reframe. */
  material?: boolean;
  /** Прямоугольники предметов в названные моменты, в точках кадра: так сборка узнаёт, где лупа. */
  probes?: Array<{ t: number; anchor: unknown }>;
  /** замеры читаемости: кегль самого мелкого текста цели в момент t, в точках готового кадра */
  legible?: Array<{ t: number; target: string }>;
  /** моменты и цели фокусов, у которых проверить строки, срезанные кадром */
  cuts?: Array<{ t: number; target: string }>;
  /** Цели фокусов в момент, когда камера к ним приходит: видна ли цель на экране. */
  unseen?: Array<{ t: number; target: string }>;
  /** момент и порог в точках готового кадра, мельче которого строки страницы называются */
  small?: { t: number; min: number };
  /** моменты и безопасная зона ленты (в точках готового кадра), за которую не должен заходить текст */
  unsafe?: { times: number[]; safe: { top: number; bottom: number; left: number; right: number } };
  /** момент, в который снять видимый текст кадра (страница и слой) */
  readText?: number;
  /** Requested source observations, indexed by segment frame and spoken beat. */
  observe?: Array<{ frame: number; beat: number }>;
  /** Селектор, который на кадрах не рисуется: так переход общим элементом получает фон без предмета. */
  hide?: string;
  /** Видимый экземпляр общего элемента перехода, если селектор встречается в скрытых видах страницы. */
  morphTarget?: string;
  /** A frozen transition background must not carry an expired line over the incoming voice. */
  hideCaptions?: boolean;
}

export interface MaterialFrame {
  at: number;
  rects: Array<{ left: number; top: number; width: number; height: number }>;
}

export interface PixelProbe { x: number; y: number; width: number; height: number; on: string; off: string }

/** Кадр: номер, картинка и её контрольная сумма. */
export type FrameObservation = Awaited<ReturnType<typeof observePage>> & {
  reportCues?: import("./report-composition.js").BoundCue[];
  pageCues?: { at: number; target: string }[];
  alsoVisible?: string[];
  holdMoved?: boolean;
  holdFailures?: Array<{ frame: number; reason: string }>;
  focusProbe?: PixelProbe;
  companionProbes?: Array<PixelProbe & { target: string }>;
  frame: number; beat: number; capture: { width: number; height: number }; md5: string;
};

export interface Shot {
  f: number;
  buf: Buffer;
  md5: string;
  /** левый край окна кадрирования в точках страницы, если кадр вырезан окном */
  x?: number;
}

/** Сцена в том виде, в каком её рендерит ядро. */
export interface RenderScene {
  page: string;
  duration: number;
  events?: import("./page.js").PageEvent[];
  /** Integer frame budget assigned by the builder; do not round its seconds again. */
  __frames?: number;
  offline?: boolean;
  __src?: string;
  __overlayOnly?: boolean;
  /** Какую часть слоя рисовать: кадровую (подсветка), экранную (карточки) или обе. */
  __layerPart?: "scene" | "screen" | "both";
  /** Материальная choreography cinematic-сцены исполняется в исходном документе. */
  __cinematicMaterial?: string;
  /** Внутренняя политика размещения semantic target в кадре. */
  __cinematicComposition?: "full-bleed" | "poster" | "console" | "column";
  /** Наезд над видео делает сборка: слой остаётся в координатах кадра. */
  __videoCamera?: boolean;
  [key: string]: unknown;
}

export const DEFAULTS: RenderOpts = { fps: 25, width: 1920, height: 1080, scale: 1 };

export function projectRect(r: MaterialFrame["rects"][number], x: number, scale: number) {
  return { left: (r.left - x) * scale, top: r.top * scale, width: r.width * scale, height: r.height * scale };
}

/** Project the material pass into the screen layer after cropping and rescaling. */
export function projectedMaterial(
  pass: { materialFrames?: MaterialFrame[]; shots: Shot[]; opts: RenderOpts }, output: RenderOpts,
): MaterialFrame[] | undefined {
  const scale = output.height / pass.opts.height;
  return pass.materialFrames?.map(({ at, rects }, index) => {
    const x = pass.shots[index]!.x ?? 0;
    return { at, rects: rects.map(r => projectRect(r, x, scale)) };
  });
}

/** Sparse preview passes share the browser, never the scene context. A crop has two passes. */
export interface FrameSelection {
  browser: Browser;
  frames: number[];
  outputHeight: number;
  inputs: RenderInput[];
  objects: Map<number, SampleObject[]>;
}

/** A preview or a transition still uses the segment's material viewport, crop and screen layer.
 * Directed transitions only need projected coordinates and can omit the PNG destination. */
export async function savePageFrame(scene: RenderScene, materialFrame: RenderOpts, output: RenderOpts,
  file?: string | ((frame:number) => string), selection?: FrameSelection) {
  const material = await renderScene(materialFrame.crop ? { ...scene, __layerPart: "scene" } : scene,
    { ...materialFrame, material: Boolean(materialFrame.crop && scene.__cinematicMaterial) }, selection);
  if (!materialFrame.crop) {
    if (typeof file === "function") for (const shot of material.shots) writeFileSync(file(shot.f), shot.buf);
    else if (file) writeFileSync(file, material.shots[0]!.buf);
    return material;
  }
  const rects = material.rects.map(r => projectRect(r, material.shots[0]!.x ?? 0, output.height / materialFrame.height));
  if (!file) return { ...material, rects };
  const temp = mkdtempSync(resolve(tmpdir(), "sc-frame-reframe-"));
  try {
    const screen = await renderScene({ ...scene, overlay: screenOverlay(scene.overlay as SceneOverlay | undefined),
      __overlayOnly: true, __layerPart: "screen", __materialFrames: projectedMaterial(material, output) }, output, selection);
    const under = resolve(temp, "material.png"), over = resolve(temp, "screen.png");
    for (const [i, shot] of material.shots.entries()) {
      writeFileSync(under, shot.buf);
      writeFileSync(over, screen.shots[i]!.buf);
      execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-i", under, "-i", over,
        "-filter_complex", `[0:v]scale=${output.width}:${output.height}:flags=lanczos[a];[a][1:v]overlay=0:0:format=auto[v]`,
        "-map", "[v]", "-frames:v", "1", typeof file === "function" ? file(shot.f) : file]);
      if (typeof file !== "function") break;
    }
    return { ...material, rects };
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

/** Runs in Chromium. A stationary box can contain a moving marker, SVG or canvas.
 * Hash its pixels in the actual capture, excluding changes elsewhere in the frame. */
async function companionPixels({ png, rects, left, scale }: {
  png: Uint8Array<ArrayBuffer>; rects: NonNullable<StageFocusState["companionRects"]>; left: number; scale: number;
}) {
  const image = await createImageBitmap(new Blob([png], { type: "image/png" }));
  try {
    return await Promise.all(rects.map(async rect => {
      const x = Math.floor((rect.x - left) * scale), y = Math.floor(rect.y * scale);
      const width = Math.ceil((rect.x + rect.width - left) * scale) - x;
      const height = Math.ceil((rect.y + rect.height) * scale) - y;
      const ctx = new OffscreenCanvas(width, height).getContext("2d")!;
      ctx.drawImage(image, -x, -y);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      const hash = await crypto.subtle.digest("SHA-256", pixels);
      return [rect.target, x, y, width, height, ...new Uint8Array(hash)];
    }));
  } finally { image.close(); }
}

export async function renderScene(
  scene: RenderScene,
  opts: Partial<RenderOpts> = {},
  selection?: FrameSelection,
): Promise<{ frames: number; shots: Shot[]; observations: FrameObservation[]; renderInputs: RenderInput[]; opts: RenderOpts; rects: Array<{ left: number; top: number; width: number; height: number }>; floor: number; materialFrames?: MaterialFrame[]; renderer?: string; overflow?: number; legible?: Array<{ t: number; target: string; px: number | null }>; cuts?: Array<{ t: number; target: string; text: string[] }>; unseen?: Array<{ t: number; target: string }>; small?: Array<{ text: string; px: number }>; captionLines?: { lines: number; text: string }; outside?: Array<{ t: number; text: string; side: string }>; text?: string; focusState?: StageFocusState }> {
  const o = { ...DEFAULTS, ...opts };
  const frames = scene.__frames ?? durationFrames(scene.duration, o.fps);
  const browser = selection?.browser ?? await chromium.launch();
  let context: BrowserContext | undefined;
  // Браузер закрывается и при ошибке кадра или пробы: иначе процесс ждал бы его вечно.
  try {
    const mounted = await mountScenePage(browser, selection ? { ...scene, offline: true } : scene, o, { trackInputs: true });
    context = mounted.context;
    const { page, renderInputs } = mounted;
    if (o.morphTarget) {
      // У одностраничного интерфейса тот же id может стоять в скрытом виде раньше нужного.
      // Отмечаем один видимый предмет в момент снимка ДО кадра без него;
      // CSS-селектор скрыл бы обе копии, а начальный кадр может показывать другой вид страницы.
      await seekScenePage(page, o.at ?? o.probes?.[0]?.t ?? 0);
      const found = await page.evaluate((selector) => {
        const shown = [...document.querySelectorAll(selector)].filter((node) => {
          const r = node.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return false;
          for (let p: Element | null = node; p; p = p.parentElement) {
            const css = getComputedStyle(p);
            if (css.display === "none" || css.visibility === "hidden" || Number(css.opacity) === 0) return false;
          }
          return true;
        });
        if (shown.length === 1) shown[0]!.setAttribute("data-sc-morph-target", "");
        return shown.length;
      }, o.morphTarget);
      if (found !== 1) throw new Error(msg("render.morphTarget", { selector: o.morphTarget, found }));
    }
    // Hide only during capture so the camera and caption layout see the same subject in both passes.
    const hidden = [o.hide && (o.morphTarget ? "[data-sc-morph-target]" : o.hide),
      o.hideCaptions && "#__st #__cap,#__st #__sub"].filter(Boolean);
    const style = hidden.length ? hidden.join(",") + "{visibility:hidden!important}" : undefined;

    const shots: Shot[] = [];
    const materialFrames: MaterialFrame[] = [];
    const observations: FrameObservation[] = [];
    const holdOrigins = new Map<number, number[]>();
    const movingHolds = new Set<number>();
    const holdFailures = new Map<number, Array<{ frame: number; reason: string }>>();
    const beatsByFrame = new Map<number, number[]>();
    const lastSample = new Map<number, number>();
    for (const { frame, beat } of o.observe ?? []) {
      lastSample.set(beat, Math.max(frame, lastSample.get(beat) ?? -1));
      const existing = beatsByFrame.get(frame);
      if (existing) existing.push(beat); else beatsByFrame.set(frame, [beat]);
    }
    const requestedFrame = o.at === undefined ? undefined : Math.round(o.at * o.fps);
    const firstFrame = requestedFrame ?? 0;
    const lastFrame = requestedFrame ?? frames - 1;
    const focusCues = Array.isArray(scene.beatFocus) ? scene.beatFocus : [];
    const beatStarts: number[] = Array.isArray(scene.starts) ? scene.starts : [];
    const watchHolds = Boolean(o.observe?.length) && focusCues.some(cue => cue?.hold);
    let focusState: StageFocusState | undefined;
    let previousCompanions: string | undefined;
    // A held object often yields the same patch on consecutive frames.
    const signatures = new Map<string, string>();
    const signature = (png: Buffer) => {
      const key = createHash("sha256").update(png).digest("hex");
      const cached = signatures.get(key);
      if (cached) return cached;
      const pixels = execFileSync(FFMPEG, ["-v", "error", "-i", "pipe:0", "-vf", "scale=32:16:flags=area",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { input: png }).toString("base64");
      signatures.set(key, pixels);
      return pixels;
    };
    // A scripted page may create its subject after mount. Accept it on any captured tick, never on a blur-only tick.
    let pending = !selection && requestedFrame === undefined && !scene.__overlayOnly && typeof scene.target === "string"
      && scene.target !== "body" ? scene.target : undefined;
    const count = selection?.frames.length ?? lastFrame - firstFrame + 1;
    for (let index = 0; index < count; index++) {
      const f = selection ? selection.frames[index]! : firstFrame + index;
      const t = f / o.fps;
      if (await seekScenePage(page, o.freeze ?? t, pending)) pending = undefined;
      const clip = await sceneClip(page, o);
      if (selection) {
        const objects = await page.evaluate(sampleObjects, { left: clip?.x ?? 0, scale: selection.outputHeight / o.height });
        selection.objects.set(f, [...selection.objects.get(f) ?? [], ...objects]);
      }
      if (o.material) materialFrames.push({ at: t, rects: await page.evaluate(() => window.__stage.materialRects()) });
      if (requestedFrame !== undefined && focusCues.some(Boolean) && !scene.__overlayOnly) {
        const { companionRects: _rects, ...observed } = await page.evaluate(bounds => window.__stage.observeFocus(bounds), clip);
        focusState = observed;
      }
      let sampledBeats = beatsByFrame.get(f);
      let dom = sampledBeats ? await observePage(page, clip) : undefined;
      let buf = await page.screenshot({ animations: "allow", style, ...(clip ? { clip } : {}),
        ...(scene.__overlayOnly ? { omitBackground: true } : {}) });
      const beat = watchHolds ? beatStarts.findLastIndex(start => t >= start) : -1;
      const hold = focusCues[beat];
      if (hold?.hold && t < Number(scene.spoken)) {
        const state = dom ?? await page.evaluate(bounds => window.__stage.observeFocus(bounds), clip);
        const failure = appliedFocusFailure(hold, state);
        if (failure) {
          const issues = holdFailures.get(beat) ?? [];
          if (!issues.some(item => item.reason === failure)) issues.push({ frame: f, reason: failure });
          holdFailures.set(beat, issues);
        } else if (state.focus) {
          const { x, y, width, height } = state.focus;
          const held = [x - (clip?.x ?? 0), y - (clip?.y ?? 0), width, height];
          const origin = holdOrigins.get(beat);
          if (origin && held.some((value, index) => Math.abs(value - origin[index]!) > 0.5)) movingHolds.add(beat);
          if (!origin) holdOrigins.set(beat, held);
          // Reuse a probe across an interval only while its captured content and position match.
          if (state.companionRects?.length && f <= (lastSample.get(beat) ?? -1)) {
            const key = JSON.stringify(await page.evaluate(companionPixels, {
              png: new Uint8Array(buf), rects: state.companionRects, left: clip?.x ?? 0, scale: o.scale,
            }));
            if (!dom && key !== previousCompanions) {
              sampledBeats = [beat];
              dom = await observePage(page, clip);
            }
            previousCompanions = key;
          }
        }
      }
      const probe = async (rect: Pick<PixelProbe, "x" | "y" | "width" | "height">, hide: string, margin = 0) => {
        const x = Math.max(clip?.x ?? 0, Math.floor(rect.x) - margin);
        const y = Math.max(0, Math.floor(rect.y) - margin);
        const width = Math.min(clip ? clip.x + clip.width : o.width, Math.ceil(rect.x + rect.width) + margin) - x;
        const height = Math.min(o.height, Math.ceil(rect.y + rect.height) + margin) - y;
        if (width <= 0 || height <= 0 || rect.x < x || rect.x + rect.width > x + width) return;
        const region = { x, y, width, height };
        const on = signature(await page.screenshot({ clip: region }));
        const off = signature(await page.screenshot({ clip: region, style: hide }));
        return { x: (x - (clip?.x ?? 0)) * o.scale, y: y * o.scale, width: width * o.scale, height: height * o.scale, on, off };
      };
      const focusProbe = dom?.focus?.visible ? await probe(dom.focus,
        "[data-sc-beat-focus=object]{outline-color:transparent!important}::highlight(sc-beat-focus){color:inherit!important;background-color:transparent!important}", 3) : undefined;
      const companionProbes = [];
      for (const rect of dom?.companionRects ?? []) {
        const pixels = await probe(rect, `${rect.selector}{transition:none!important;opacity:0!important}`);
        if (pixels) companionProbes.push({ target: rect.target, ...pixels });
      }
      const subframes = await motionSampleTimes(page, scene, o, t);
      if (subframes.length) {
        const subs: Buffer[] = [];
        for (const subframe of subframes) {
          await seekScenePage(page, subframe);
          subs.push(await page.screenshot({ animations: "allow", style, ...(clip ? { clip } : {}) }));
        }
        buf = await averageFrames(subs);
      }
      const md5 = createHash("md5").update(buf).digest("hex");
      shots.push({ f, buf, md5, ...(clip ? { x: clip.x } : {}) });
      if (sampledBeats && dom) {
        const capture = { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
        const { companionRects: _rects, ...observed } = dom;
        const reportCues = scene.provider === "report" && !observations.length
          ? await page.evaluate(() => window.__scBoundCues) : undefined;
        // Read resolved anchors after the slide runtime has distributed its entrances.
        const pageCues = !observations.length && (scene.provider === "slides" || scene.provider === "page")
          ? await page.evaluate(() => {
            if (!document.documentElement.hasAttribute("data-sc-page")) return;
            const slide = document.body.hasAttribute("data-slidecast-elements");
            return [...document.querySelectorAll<HTMLElement>("[data-at]")].map((el, i) => {
              const d = el.dataset;
              const at = Number(d.at) + (slide ? Number(d.delay || 0) : 0);
              const name = d.cinematicTarget || el.id || "element " + (i + 1);
              return { at, target: [d.enter || d.kinetic || d.type, name].filter(Boolean).join(" ") };
            }).filter(c => Number.isFinite(c.at));
          }) : undefined;
        for (const beat of sampledBeats) observations.push({ ...observed, ...(reportCues ? { reportCues } : {}),
          ...(pageCues ? { pageCues } : {}),
          ...(focusProbe ? { focusProbe } : {}),
          ...(companionProbes.length ? { companionProbes } : {}), beat, frame: f, md5, capture });
      }
    }
    if (pending) throw new Error("camera-target-not-observed: " + pending);
    for (const sample of observations) {
      if (movingHolds.has(sample.beat)) sample.holdMoved = true;
      const failures = holdFailures.get(sample.beat);
      if (failures) sample.holdFailures = failures;
    }
    const rects: Array<{ left: number; top: number; width: number; height: number }> = [];
    for (const probe of o.probes ?? []) {
      await seekScenePage(page, probe.t);
      const target = probe.anchor && typeof probe.anchor === "object" ? (probe.anchor as { target?: unknown }).target : undefined;
      const anchor = o.morphTarget && target === o.morphTarget
        ? { target: "[data-sc-morph-target]" } : probe.anchor;
      rects.push(await page.evaluate((a) => window.__stage.rectOf(a), anchor));
    }
    // Кегль текста цели в точках снимка: плотность снимка (у кадрирования — отношение высот
    // кадров) переводит точки страницы в точки готового кадра.
    const legible: Array<{ t: number; target: string; px: number | null }> = [];
    for (const l of o.legible ?? []) {
      await seekScenePage(page, l.t);
      const css = await page.evaluate((sel) => window.__stage.fontPx(sel), l.target);
      legible.push({ ...l, px: css === null ? null : Number((css * o.scale).toFixed(1)) });
    }
    const cuts: Array<{ t: number; target: string; text: string[] }> = [];
    for (const c of o.cuts ?? []) {
      await seekScenePage(page, c.t);
      const text = await page.evaluate((sel) => window.__stage.cutText(sel), c.target);
      if (text.length) cuts.push({ ...c, text });
    }
    const unseen: Array<{ t: number; target: string }> = [];
    for (const u of o.unseen ?? []) {
      await seekScenePage(page, u.t);
      if (!(await page.evaluate((sel) => window.__stage.shown(sel), u.target))) unseen.push(u);
    }
    // Мелкий текст страницы — в точках готового кадра: порог переводится в точки страницы.
    let small: Array<{ text: string; px: number }> = [];
    if (o.small) {
      await seekScenePage(page, o.small.t);
      small = (await page.evaluate((m) => window.__stage.smallText(m), o.small.min / o.scale))
        .map((x) => ({ ...x, px: Number((x.px * o.scale).toFixed(1)) }));
    }
    let text: string | undefined;
    if (o.readText !== undefined) {
      await seekScenePage(page, o.readText);
      text = await page.evaluate(() => window.__stage.visibleText());
      const model = await observeIslands(page, await sceneClip(page, o));
      if (model.islandText) text += " " + model.islandText;
    }
    // Текст за безопасной зоной ленты — в каждый названный момент, с наездом камеры.
    const outside: Array<{ t: number; text: string; side: string }> = [];
    for (const t of o.unsafe?.times ?? []) {
      await seekScenePage(page, t);
      const k = o.scale ?? 1;
      const zone = { top: o.unsafe!.safe.top / k, bottom: o.unsafe!.safe.bottom / k, left: o.unsafe!.safe.left / k, right: o.unsafe!.safe.right / k };
      for (const x of await page.evaluate((z) => window.__stage.outsideSafe(z), zone)) {
        if (!outside.some((y) => y.text === x.text)) outside.push({ t, ...x });
      }
    }
    // Верх полосы субтитров: над ним сборка держит линзу лупы.
    const floor = await page.evaluate(() => window.__stage.floor());
    // Чем нарисован кадр, говорит сама страница: пометку она ставит только после настоящей
    // отрисовки (экран в перспективе — WebGL). Сборка переносит её в отчёт сцены.
    const renderer = scene.__overlayOnly ? undefined
      : await page.evaluate(() => document.body?.dataset.screenRenderer).catch(() => undefined);
    // Слайд, которому не хватило места и при предельном ужатии, говорит, на сколько точек сетки.
    const overflow = scene.__overlayOnly ? undefined
      : await page.evaluate(() => Number(document.body?.dataset.overflow) || undefined).catch(() => undefined);
    const captionLines = await page.evaluate(() => window.__stage.captionLines()).catch(() => ({ lines: 0, text: "" }));
    const inputs = await renderInputs();
    selection?.inputs.push(...inputs);
    return { frames, shots, observations, renderInputs: inputs, opts: o, rects, floor, ...(focusState ? { focusState } : {}), ...(text !== undefined ? { text } : {}),
      ...(o.material ? { materialFrames } : {}),
      ...(captionLines.lines ? { captionLines } : {}), ...(outside.length ? { outside } : {}), ...(legible.length ? { legible } : {}),
      ...(cuts.length ? { cuts } : {}), ...(unseen.length ? { unseen } : {}), ...(small.length ? { small } : {}),
      ...(renderer ? { renderer } : {}), ...(overflow ? { overflow } : {}) };
  } catch (e) {
    throw stageError(e);
  } finally {
    if (selection) await context?.close();
    else await browser.close();
  }
}

/**
 * Слой композиции живёт в странице, куда словарь сообщений не попадает, поэтому он бросает
 * устойчивый код `sc-stage:<код>:<цель>`, а слова на языке запуска подставляются здесь.
 */
function stageError(e: unknown): unknown {
  const m = /sc-stage:(\w+):([^\n]*)/.exec(String((e as Error)?.message ?? ""));
  return m ? new Error(msg(`stage.${m[1]}`, { target: m[2]!.trim() })) : e;
}

/**
 * `ffmpeg` без блокировки цикла событий: сборка рисует несколько сцен сразу, и синхронный вызов
 * остановил бы браузеры соседних сцен.
 */
const ffAsync = promisify(execFile);

/** Среднее нескольких снимков одного размера — кадр с размытием движения. */
async function averageFrames(frames: Buffer[]): Promise<Buffer> {
  const dir = mkdtempSync(resolve(tmpdir(), "sc-blur-"));
  try {
    frames.forEach((b, i) => writeFileSync(resolve(dir, `${String(i).padStart(3, "0")}.png`), b));
    const { stdout } = await ffAsync(FFMPEG, ["-nostdin", "-loglevel", "error", "-i", resolve(dir, "%03d.png"),
      "-vf", `tmix=frames=${frames.length},select=eq(n\\,${frames.length - 1})`, "-frames:v", "1",
      "-f", "image2pipe", "-vcodec", "png", "-"], { maxBuffer: 256 * 1024 * 1024, encoding: "buffer" });
    return stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Кадры → сегмент. `filter` — граф поверх кадров (лупа), в том же проходе кодирования. */
export async function encode(shots: Shot[], out: string, o: RenderOpts, filter: string[] = []): Promise<string> {
  const e = o.encode ?? ENCODE;
  // Compare every captured image. A static-looking scene can still contain
  // one blink, a timed caption, an animated asset or a post-capture effect.
  const still = shots.length > 1 && !filter.length && shots.every(shot=>shot.buf.equals(shots[0]!.buf));
  const dir = mkdtempSync(out + ".frames-");
  // Кадры на диске — только на время кодирования, и при его ошибке тоже убираются.
  try {
    (still ? [shots[0]!] : shots).forEach((s, i) =>
      writeFileSync(`${dir}/${String(i).padStart(5, "0")}.png`, s.buf),
    );
    await ffAsync(FFMPEG, [
      "-nostdin", "-y", "-loglevel", "error",
      "-framerate", String(o.fps), ...(still
        ? ["-loop", "1", "-i", `${dir}/00000.png`, "-frames:v", String(shots.length)]
        : ["-i", `${dir}/%05d.png`, ...filter]),
      "-c:v", "libx264", "-preset", e.preset, "-crf", String(e.crf),
      "-pix_fmt", e.pix, "-g", String(o.fps * (still ? 10 : 2)), out,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

// Сравниваются РАЗРЕШЁННЫЕ ПУТИ, а не URL со строкой пути: файловый URL
// процентно кодирован (путь с пробелом не совпадёт никогда), а URL модуля
// уже разрешён по ссылкам, тогда как argv[1] — нет. В обоих случаях блок
// молча не исполняется: команда печатает пустоту с кодом 0.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scene = JSON.parse(readFileSync(String(args.scene), "utf8")) as RenderScene;
  const opts: Partial<RenderOpts> = {};
  if (args.at !== undefined && args.at !== true) opts.at = Number(args.at);
  if (args.freeze !== undefined && args.freeze !== true) opts.freeze = Number(args.freeze);
  const { frames, shots, opts: o } = await renderScene(scene, opts);
  if (args["frames-only"]) {
    console.log(JSON.stringify({ frames: shots.length, expected: frames,
      md5: shots.map((s) => s.md5) }, null, 1));
  } else {
    await encode(shots, String(args.out), o);
    console.log(JSON.stringify({ frames: shots.length, out: args.out }));
  }
}
