/** A DOM sample from the same clock tick as the browser screenshot. Coordinates are CSS pixels. */
export async function observePage(clip?: {x:number;y:number;width:number;height:number}) {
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
    .filter(seen).map(el => ({ id: el.dataset.compositionObject ?? el.dataset.scOutcome, focused: el.hasAttribute("data-composition-focus"), text: el.innerText.slice(0, 400), ...box(el) }));
  const traces = Array.from(document.querySelectorAll<SVGElement>("[data-trace-from][data-trace-to]"))
    .filter(seen).map(el => ({from:el.dataset.traceFrom,to:el.dataset.traceTo}));
  // Measure each code block independently at the same tick as the captured frame.
  const visibleCodeRect = (rect:DOMRect, el:Element) => {
    let left = Math.max(rect.left, clip?.x ?? 0), top = Math.max(rect.top, clip?.y ?? 0);
    let right = Math.min(rect.right, clip ? clip.x+clip.width : innerWidth);
    let bottom = Math.min(rect.bottom, clip ? clip.y+clip.height : innerHeight);
    for (let parent: Element | null = el; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      const bounds = parent.getBoundingClientRect();
      // Overflow is clipped inside the border. clientLeft also handles a left-hand scrollbar.
      const html = parent instanceof HTMLElement ? parent : null;
      const scaleX = html?.offsetWidth ? bounds.width/html.offsetWidth : 1;
      const scaleY = html?.offsetHeight ? bounds.height/html.offsetHeight : 1;
      const x = bounds.left + (html?.clientLeft ?? 0)*scaleX;
      const y = bounds.top + (html?.clientTop ?? 0)*scaleY;
      if (css.overflowX !== "visible") { left=Math.max(left,x); right=Math.min(right,html ? x+html.clientWidth*scaleX : bounds.right); }
      if (css.overflowY !== "visible") { top=Math.max(top,y); bottom=Math.min(bottom,html ? y+html.clientHeight*scaleY : bounds.bottom); }
    }
    return right>left && bottom>top;
  };
  const codeStyles = Array.from(document.querySelectorAll("pre code, pre.code, [data-sc-code]"))
    .filter(block => seen(block) && visibleCodeRect(block.getBoundingClientRect(),block) && !block.parentElement?.closest("pre code, pre.code, [data-sc-code]"))
    .map(block => {
      const colours = new Set<string>();
      const tokens = new Set<string>();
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
        if (el.closest("[class*='tk-'], .token, .hljs-keyword, .hljs-string, .shiki span[style], [data-token]")) tokens.add(colour);
      }
      const rgb = (colour: string) => colour.match(/[\d.]+/g)?.slice(0,3).map(Number) ?? [];
      const distinct = [...tokens].some(token => [...colours].some(other => {
        const a = rgb(token), b = rgb(other);
        return a.length === 3 && b.length === 3 && a.some((v,i) => Math.abs(v-b[i]!) >= 32);
      }));
      return {colours:[...colours], distinct, probed:block.hasAttribute("data-sc-style-probe"), target:block.closest<HTMLElement>("[data-scene-target]")?.dataset.sceneTarget};
    });
  const active = document.querySelector<HTMLElement>("[data-sc-beat-focus]");
  const range = CSS.highlights.get("sc-beat-focus")?.values().next().value as Range | undefined;
  const rect = range?.getBoundingClientRect() ?? active?.getBoundingClientRect();
  const focus = active && rect ? { target: active.dataset.sceneTarget, expression: range?.toString(),
    x: rect.x, y: rect.y, width: rect.width, height: rect.height, visible: seen(active) &&
    rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight } : null;
  return { moment: document.documentElement.dataset.scMoment, codeStyles, focus, focusError: document.documentElement.dataset.scFocusError, viewport: { width: innerWidth, height: innerHeight }, dpr: devicePixelRatio, images: images.filter(image => image !== null), traces, focusedObjects };
}
