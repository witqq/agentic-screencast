import type { Page } from "playwright";
import { clippedRect, intersectsVisibleRect, type CaptureRect } from "./dom-visibility.js";

/** Describe a failure to observe the applied effect in the actual capture window. */
export function appliedFocusFailure(cue: { target: string; expression?: string; alsoVisible?: string[] }, state: StageFocusState): string | undefined {
  const { focus, focusError } = state;
  if (focus?.target !== cue.target || focus.expression !== cue.expression) return focusError ?? "target-not-observed";
  if (!focus.visible) return "focus-out-of-frame";
  for (const name of cue.alsoVisible ?? []) {
    if (!state.alsoVisible?.includes(name)) return focusError ?? "companion-not-observed: " + name;
  }
  return undefined;
}

/** A DOM sample from the same clock tick as the browser screenshot. Coordinates are CSS pixels. */
export async function observePage(page: Page, clip?: CaptureRect) {
  // A standalone code check runs without a mounted stage.
  const { readIslands, ...outer } = await page.evaluate<Awaited<ReturnType<typeof readPageObservation>>>(
    `(clippedRect => (${readPageObservation})(${intersectsVisibleRect}, ${JSON.stringify(clip ?? null)}))(${clippedRect})`);
  return { ...outer, ...(readIslands ? await observeIslands(page, clip) : {}) };
}

/** The host has already sought each model. Read its own layout without exposing its DOM to the host. */
export async function observeIslands(page: Page, clip?: CaptureRect) {
  const selector = 'figure.semantic-island[data-island-document][data-island-state="live"] > iframe.semantic-island-frame[srcdoc][sandbox="allow-scripts"]';
  const frames = await page.$$(selector);
  const parts: string[] = [];
  let missing = false;
  for (const handle of frames) {
    try {
      const area = await handle.evaluate((node, crop) => {
        if (!(node instanceof HTMLIFrameElement) || !node.isConnected || !window.__reportIslands ||
            node.srcdoc !== node.parentElement?.dataset.islandDocument ||
            !node.checkVisibility({opacityProperty:true,visibilityProperty:true})) return;
        const bounds = node.getBoundingClientRect();
        const seen = window.__stage.clippedRect(bounds, node, crop, false);
        if (!seen) return;
        for (let el: Element | null = node; el; el = el.parentElement) {
          const css = getComputedStyle(el);
          if (Number(css.opacity) < 0.05) return;
          // A bounding rectangle alone cannot locate text in a tilted or masked document.
          if (css.clipPath !== "none" || css.maskImage !== "none") return null;
          if (css.transform !== "none") {
            const m = new DOMMatrixReadOnly(css.transform);
            if (!m.is2D || m.a <= 0 || m.d <= 0 || m.b || m.c) return null;
          }
        }
        // Report frames have no padding or border. Convert the surviving region to viewport fractions.
        return { x: (seen.x - bounds.x) / bounds.width, y: (seen.y - bounds.y) / bounds.height,
          width: seen.width / bounds.width, height: seen.height / bounds.height };
      }, clip);
      if (area === undefined) continue;
      const frame = area && await handle.contentFrame();
      if (!area || !frame || frame.parentFrame() !== page.mainFrame() || frame.url() !== "about:srcdoc") {
        missing = true;
        continue;
      }
      const text = await frame.evaluate(box => {
        if (location.href !== "about:srcdoc" || !window.__stage) return "";
        return window.__stage.visibleText({
          x: box.x * innerWidth, y: box.y * innerHeight,
          width: box.width * innerWidth, height: box.height * innerHeight,
        }).replace(/\s+/gu, " ").trim().slice(0, 600);
      }, area);
      if (text) parts.push(text);
      else missing = true;
    } catch (error) {
      // The document may have been replaced between layout and the read.
      if (!(error instanceof Error) || !/detached|execution context was destroyed/i.test(error.message)) throw error;
      missing = true;
    } finally { await handle.dispose(); }
  }
  return { ...(parts.length ? { islandText: parts.join(" / ") } : {}), ...(missing ? { islandGap: true } : {}) };
}

async function readPageObservation(intersects: typeof intersectsVisibleRect, clip: CaptureRect | null) {
  const box = (el: Element) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };
  const inViewport = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
      rect.left < innerWidth && rect.top < innerHeight;
  };
  const seen = (el: Element) => {
    if (!inViewport(el)) return false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.visibility === "hidden" || css.display === "none" || Number(css.opacity) === 0) return false;
    }
    return true;
  };
  const images = await Promise.all(Array.from(document.images).map(async (img, index) => {
    if (!seen(img)) return null;
    const url = img.currentSrc;
    const path = url.startsWith("data:") ? "" : new URL(url, location.href).pathname;
    const raster = /^data:image\/(?:png|jpeg|webp|gif|avif|bmp)[;,]/i.test(url) ||
      /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(path);
    let sourceWidth: number | null = null, sourceHeight: number | null = null;
    if (raster) {
      // Loading the selected resource without its srcset descriptor gives its actual pixels.
      const resource = new Image();
      resource.src = url;
      try {
        await resource.decode();
        sourceWidth = resource.naturalWidth;
        sourceHeight = resource.naturalHeight;
      } catch { /* Missing dimensions require inspection of the original asset. */ }
    }
    return { index, name: path.split("/").pop() || img.alt || `image-${index + 1}`,
      sourceWidth, sourceHeight, ...box(img), fit: getComputedStyle(img).objectFit };
  }));
  const focusedObjects = Array.from(document.querySelectorAll<HTMLElement>('[data-composition-focus], [data-composition-object][data-role="result"], [data-sc-outcome]'))
    .filter(el => seen(el) && intersects(el.getBoundingClientRect(),el,clip,false,true)).map(el => ({ id: el.dataset.compositionObject ?? el.dataset.scOutcome, focused: el.hasAttribute("data-composition-focus"), text: el.innerText.slice(0, 400), ...box(el) }));
  const traces = Array.from(document.querySelectorAll<SVGElement>("[data-trace-from][data-trace-to]"))
    .filter(seen).map(el => ({from:el.dataset.traceFrom,to:el.dataset.traceTo}));
  // Measure each code block independently at the same tick as the captured frame.
  const visibleCodeRect = (rect: DOMRect, element: Element) => intersects(rect, element, clip);
  type Colour = [number, number, number, number];
  const rgb = (colour: string): Colour | undefined => {
    const values = /^rgba?\(([^)]+)\)$/.exec(colour)?.[1]?.split(",").map(Number);
    if (!values || (values.length !== 3 && values.length !== 4)) return undefined;
    return [values[0]!, values[1]!, values[2]!, values[3] ?? 1];
  };
  const luminance = (colour: number[]) => [0.2126, 0.7152, 0.0722]
    .reduce((sum, weight, index) => {
      const component = colour[index]! / 255;
      return sum + weight * (component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4);
    }, 0);
  function over(front: Colour, back: Colour): Colour {
    const visibleBack = back[3] * (1 - front[3]);
    const alpha = front[3] + visibleBack;
    if (!alpha) return [0, 0, 0, 0];
    return [
      (front[0] * front[3] + back[0] * visibleBack) / alpha,
      (front[1] * front[3] + back[1] * visibleBack) / alpha,
      (front[2] * front[3] + back[2] * visibleBack) / alpha,
      alpha,
    ];
  }
  function codeContrast(el: Element, foreground: Colour): number | undefined {
    let ink = foreground;
    let paper: Colour = [0, 0, 0, 0];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const opacity = Number(style.opacity);
      // A root or body background may be propagated to the canvas outside the opacity group.
      if (opacity < 1 && (node === document.body || node === document.documentElement)) return undefined;
      if (style.filter !== "none" || style.mixBlendMode !== "normal") return undefined;
      if (paper[3] < 1) {
        const fill = rgb(style.backgroundColor);
        if (!fill || style.backgroundImage !== "none") return undefined;
        ink = over(ink, fill);
        paper = over(paper, fill);
      }
      // CSS opacity applies to the whole painted group before it meets the next background.
      ink[3] *= opacity;
      paper[3] *= opacity;
    }
    const canvas: Colour = [255, 255, 255, 1];
    const light = luminance(over(ink, canvas));
    const base = luminance(over(paper, canvas));
    return (Math.max(light, base) + 0.05) / (Math.min(light, base) + 0.05);
  }
  const codeStyles = Array.from(document.querySelectorAll("pre code, pre.code, [data-sc-code]"))
    .filter(block => seen(block) && visibleCodeRect(block.getBoundingClientRect(),block) && !block.parentElement?.closest("pre code, pre.code, [data-sc-code]"))
    .map(block => {
      const colours = new Set<string>();
      const tokens = new Set<string>();
      let minimumContrast: number | undefined;
      let contrastMeasured = true;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const el = node.parentElement;
        if (!el || !node.textContent?.trim() || el.closest(".no, [aria-hidden=true]") || !seen(el)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (!visibleCodeRect(box,el)) continue;
        const colour = getComputedStyle(el).color;
        if (/^rgba\(.*?,\s*0\)$/.test(colour)) continue;
        colours.add(colour);
        const foreground = rgb(colour);
        const ratio = foreground && codeContrast(el, foreground);
        if (ratio !== undefined) {
          minimumContrast = Math.min(minimumContrast ?? Infinity, ratio);
        } else {
          contrastMeasured = false;
        }
        if (el.closest("[class*='tk-'], .token, .hljs-keyword, .hljs-string, .shiki span[style], [data-token]")) tokens.add(colour);
      }
      const distinct = [...tokens].some(token => [...colours].some(other => {
        const a = rgb(token), b = rgb(other);
        return a && b && a.slice(0, 3).some((value, index) => Math.abs(value - b[index]!) >= 32);
      }));
      return {colours:[...colours], distinct, minimumContrast: contrastMeasured ? minimumContrast ?? null : null, probed:block.hasAttribute("data-sc-style-probe"), target:block.closest<HTMLElement>("[data-scene-target]")?.dataset.sceneTarget};
    });
  const focus = window.__stage?.observeFocus(clip ?? undefined) ?? { focus: null };
  // Read only the caption that was actually laid out on the screen layer at this tick.
  const layer = window.__stage && document.getElementById("__st");
  const fade = layer?.querySelector("#__fade");
  const obscured = fade && seen(fade) && Number(getComputedStyle(fade).opacity) >= 0.95;
  const caption = !obscured && layer && Array.from(layer.querySelectorAll<HTMLElement>("#__sub, #__captext"))
    .find(node => seen(node) && Number(getComputedStyle(node.id === "__captext" ? node.parentElement! : node).opacity) > 0.05);
  const captionText = caption && Array.from(caption.querySelectorAll<HTMLElement>(".__word").length
    ? caption.querySelectorAll<HTMLElement>(".__word") : [caption])
    .filter(node => seen(node) && intersects(node.getBoundingClientRect(), node, clip, true, true))
    .map(node => Array.from(node.childNodes, part => part instanceof HTMLImageElement ? part.alt : part.textContent).join(""))
    .join("").trim();
  // This is a layout sample. The final mix can still obscure the browser layer.
  const layout = !obscured && window.__stage?.visibleText(clip ?? { x: 0, y: 0, width: innerWidth, height: innerHeight });
  const readIslands = !obscured && !!window.__stage && !!window.__reportIslands;
  return { readIslands, ...(window.__scDirection?.last ? {direction:window.__scDirection.last} : {}), moment: document.documentElement.dataset.scMoment, codeStyles, ...focus,
    ...(layout ? { layoutText: layout.replace(/\s+/gu, " ").trim().slice(0, 600) } : {}),
    ...(captionText ? { captionText } : {}),
    viewport: { width: innerWidth, height: innerHeight }, dpr: devicePixelRatio, images: images.filter(image => image !== null), traces, focusedObjects };
}
