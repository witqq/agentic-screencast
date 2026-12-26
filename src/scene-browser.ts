import type { Browser, Page } from "playwright";
import type { PageRect } from "./page.js";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fontFaceCss, themeFamilies, FONT_PROBE } from "./fonts.js";
import { inspectScene } from "./observe-subject.js";
import { parseOverlay } from "./overlay.js";
import { recordRenderInputs } from "./render-inputs.js";
import { UI_OVERVIEW_BRIDGE } from "./ui-overview.js";
import { REPORT_COMPOSITION_BRIDGE } from "./report-composition.js";
import type { RenderOpts, RenderScene } from "./render.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLOCK = readFileSync(resolve(HERE, "browser", "clock.js"), "utf8");
const STAGE = UI_OVERVIEW_BRIDGE + "\n" + readFileSync(resolve(HERE, "browser", "stage.js"), "utf8") + "\n" + REPORT_COMPOSITION_BRIDGE;

export interface SampleObject extends PageRect {
  id: string;
  kind: "dom" | "canvas" | "caption";
  text?: string;
}

/** Runs on the capture tick. Keep the full box, including the portion outside the crop. */
export function sampleObjects({ left, scale }: { left: number; scale: number }): SampleObject[] {
  const objects: SampleObject[] = [];
  const add = (id: string, kind: SampleObject["kind"], box: PageRect, text?: string) => {
    const { x, y, width, height } = box;
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0)
      objects.push({ id, kind, text, x: (x - left) * scale, y: y * scale, width: width * scale, height: height * scale });
  };
  for (const {id, box} of window.__scObjects ?? []) add(id, "canvas", box);
  for (const el of document.querySelectorAll("[data-sc-object], [data-composition-object], [data-composition-slot], #__st #__captext, #__st #__sub")) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const group = el.closest("[data-composition-id]")?.getAttribute("data-composition-id");
    const item = el.getAttribute("data-composition-object") ?? el.getAttribute("data-composition-slot");
    const name = el.getAttribute("data-sc-object") || (group && item && !el.hasAttribute("data-composition-hidden")
      && !el.hasAttribute("data-composition-empty") ? group + "." + item : undefined);
    if (name) add(name, "dom", el.getBoundingClientRect());
    else if (el.id === "__captext" || el.id === "__sub") {
      const lines = [...el.querySelectorAll(".__line")];
      for (const [i, line] of (lines.length ? lines : [el]).entries()) {
        const text = line.textContent?.trim();
        if (text) add(el.id + (i ? "-" + i : ""), "caption", line.getBoundingClientRect(), text);
      }
    }
  }
  return objects;
}

function watchAuthoredMotion() {
  const host = window as Window & { __scHasAuthoredMotion?: () => boolean };
  // Data blocks, including the JSON metadata used by authored HTML, cannot change the DOM.
  const classicScript = /^(?:(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/;
  const canRun = (node: Element) => {
    if (node.matches("iframe, object, embed")) return true;
    if (node.localName === "script") {
      const type = (node.getAttribute("type") ?? "").trim().toLowerCase();
      if (type === "module" || (!type || classicScript.test(type)) && !node.hasAttribute("nomodule")) return true;
    }
    return node.getAttributeNames().some(name => name.startsWith("on") && name in node);
  };
  const visited = new WeakSet<Element>();
  const sawMotion = (root: Node) => {
    if (!(root instanceof Element)) return false;
    for (const element of [root, ...root.querySelectorAll("*")]) {
      if (visited.has(element)) continue;
      visited.add(element);
      if (canRun(element)) return true;
    }
    return false;
  };
  // Store potential behavior during initialization, before a script can remove its tag.
  const active = (mutations: MutationRecord[]) => mutations.some(mutation => [...mutation.addedNodes].some(sawMotion));
  let observed = false;
  const probe = new MutationObserver(mutations => {
    if (active(mutations)) {
      observed = true;
      probe.disconnect();
    }
  });
  probe.observe(document, { childList: true, subtree: true });
  host.__scHasAuthoredMotion = () => {
    observed ||= active(probe.takeRecords());
    probe.disconnect();
    delete host.__scHasAuthoredMotion;
    return observed || typeof window.renderAt === "function" || [...document.querySelectorAll("*")].some(canRun);
  };
}

/** Use the exported frame's camera window, including its rounding to capture pixels. */
export async function sceneClip(page: Page, frame: Pick<RenderOpts, "width" | "height" | "scale" | "crop">) {
  if (!frame.crop) return undefined;
  const mid = await page.evaluate(() => window.__stage.focusX());
  const left = Math.max(0, Math.min(frame.width - frame.crop.width, mid - frame.crop.width / 2));
  return { x: Math.round(left * frame.scale) / frame.scale, y: 0, width: frame.crop.width, height: frame.height };
}

/** Advance the page and its embedded compositions in capture order. */
export async function seekScenePage(page: Page, time: number, observeTarget?: string): Promise<boolean> {
  const result = await page.evaluate(inspectScene, {seek:true as const, t:time, target:observeTarget});
  if (result.status !== "seek") throw new Error("Expected a scene seek");
  const {seen,managed} = result;
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    // The host speaks to isolated models only through their message bridge.
    if (managed && frame.url() === "about:srcdoc") {
      const element = await frame.frameElement();
      try {
        if (await element.evaluate(n => n instanceof Element && n.matches("iframe.semantic-island-frame[sandbox]"))) continue;
      } finally { await element.dispose(); }
    }
    await frame.evaluate((t) => window.__clock?.seek(t), time).catch(() => {});
  }
  return seen;
}

export async function motionSampleTimes(page: Page, scene: RenderScene,
  frame: Pick<RenderOpts, "motionBlur" | "fps" | "freeze">, time: number,
): Promise<number[]> {
  const blur = frame.motionBlur;
  if (!blur || blur.samples <= 1 || frame.freeze !== undefined || scene.__overlayOnly
    || !await page.evaluate(t => window.__stage.moving(t), time)) return [];
  return Array.from({ length: blur.samples }, (_, index) =>
    time + ((index + 0.5) / blur.samples - 0.5) * blur.shutter / frame.fps);
}

export async function invalidCameraTargets(page: Page, targets: string[]): Promise<string[]> {
  if (!targets.length) return [];
  return page.evaluate(selectors => selectors.filter(selector => {
    try { document.querySelector(selector); return false; }
    catch { return true; }
  }), targets);
}

/** Load the same browser scene for inspection, previews and recording. */
export async function mountScenePage(browser: Browser, scene: RenderScene,
  o: Pick<RenderOpts, "width" | "height" | "scale" | "crop">,
  options: { inspect?: "bindings" | "frame"; inspectFocus?: boolean; trackInputs?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width: o.width, height: o.height },
    deviceScaleFactor: o.scale,
  });
  try {
    // Часы внедряются ДО документа — иначе композиция успеет прочитать реальные.
    await ctx.addInitScript({ content: CLOCK });
    // Композиция — тоже до документа, а не тегом <script> в него. Причина
    // в подложках-снимках интерфейса: в файле MHTML скрипты документа
    // не исполняются вовсе, и добавленный тег молча ничего не делает,
    // а кадр при этом получается — просто без зума и подсветки.
    await ctx.addInitScript({ content: options.inspectFocus
      ? STAGE + "\n;(" + watchAuthoredMotion.toString() + ")();" : STAGE });
    const page = await ctx.newPage();
    if (scene.pageInput && !scene.__overlayOnly) {
      const url = pathToFileURL(resolve(scene.__src ?? HERE,scene.page)).href;
      await page.addInitScript(({url, input}) => {
        if (window === window.top && location.href === url)
          Object.defineProperty(window,"screencast",{ value:JSON.parse(input) });
      },{url, input:JSON.stringify(scene.pageInput)});
    }
    const renderInputs = options.trackInputs ? recordRenderInputs(page, scene.__src ?? HERE) : async () => [];
    // Снимок интерфейса самодостаточен: сеть в прогоне запрещена, чтобы
    // «работает» не означало «дотянулось до живого сервера».
    if (scene.offline) {
      await page.route("**", (r) =>
        r.request().url().startsWith("file:") ? r.continue() : r.abort());
    }
    if (scene.__overlayOnly) {
      await page.goto("about:blank");
      await page.evaluate(() => { document.documentElement.style.background = "transparent"; });
    } else {
      await page.goto(pathToFileURL(resolve(scene.__src ?? HERE, scene.page)).href, {
        waitUntil: "load",
      });
    }
    // Binding inspection receives the normalized preview. Its provisional
    // seconds have lost the speech anchors needed for spacing checks.
    let staged = scene.overlay && options.inspect!=="bindings"
      ? { ...scene, overlay: parseOverlay(JSON.stringify(scene.overlay)) } : scene;
    // Шрифты темы — из набора, вшитыми в страницу; кадр снимается только после того, как они
    // загружены на латинице и кириллице, и слайд перемерен уже ими.
    const families = themeFamilies(scene.theme as Record<string, string> | undefined).map((f) => f.family);
    const authoredMotion = Boolean(options.inspectFocus) && !scene.__overlayOnly && await page.evaluate(() =>
      (window as Window & { __scHasAuthoredMotion?: () => boolean }).__scHasAuthoredMotion?.() ?? false);
    const invalidTarget = typeof scene.target === "string" && scene.target && scene.target !== "body"
      ? (await invalidCameraTargets(page, [scene.target]))[0] : undefined;
    if (invalidTarget) {
      if (!options.inspect) throw new Error(`Invalid scene camera selector: ${invalidTarget}`);
      // Continue independent checks after recording a definitive camera error.
      staged = { ...staged, target: undefined, focusRoot: staged.focusRoot ?? invalidTarget };
    }
    // The stage receives the resolved display intervals only. Audio paths belong to the mixer.
    const { eventCues: _cues, __render: _material, __layer: _screen, __wav: _voice,
      music: _music, sfx: _sounds, transition: _transition, ...display } = staged;
    const issue = await page.evaluate(({ material, inspection }) => window.__stage.mount(material, inspection), {
      inspection: invalidTarget ? "camera-invalid" as const : options.inspect,
      material: { ...display, __fontCss: fontFaceCss(scene.theme as Record<string, string> | undefined),
        ...(o.crop ? { __cropWidth: o.crop.width, ...(o.crop.overview ? { __uiOverview: true } : {}) } : {}) },
    });
    if (families.length) {
      await page.evaluate(async ({ fams, probe }) => {
        await Promise.all(fams.flatMap((f) => ["400", "700"].map((w) => document.fonts.load(`${w} 40px "${f}"`, probe))));
        await document.fonts.ready;
        (window as unknown as { __refit?: () => void }).__refit?.();
      }, { fams: families, probe: FONT_PROBE });
    }
    return { context: ctx, page, renderInputs, authoredMotion, invalidTarget, issue };
  } catch (error) {
    await ctx.close();
    throw error;
  }
}
