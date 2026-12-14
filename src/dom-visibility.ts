export interface CaptureRect { x: number; y: number; width: number; height: number }

/** Runs in the browser in both the scene stage and the standalone code-page check. */
export function clippedRect(rect: DOMRect, element: Element, clip?: CaptureRect | null, includeOwnClip = true): CaptureRect | undefined {
  let left = Math.max(rect.left, clip?.x ?? 0);
  let top = Math.max(rect.top, clip?.y ?? 0);
  let right = Math.min(rect.right, clip ? clip.x + clip.width : innerWidth);
  let bottom = Math.min(rect.bottom, clip ? clip.y + clip.height : innerHeight);
  const root = document.documentElement;
  const hasContainment = (style: CSSStyleDeclaration) => style.contain !== "none" || style.contentVisibility !== "visible";
  const usesViewportClip = (node: Element, style: CSSStyleDeclaration): boolean => {
    if (node === root) return true;
    if (node !== document.body || root.localName !== "html" || node.parentElement !== root) return false;
    // CSS Overflow §3.3: body overflow moves to the viewport only when
    // both root axes are visible and neither box establishes containment.
    const rootStyle = getComputedStyle(root);
    return rootStyle.overflowX === "visible" && rootStyle.overflowY === "visible"
      && !hasContainment(rootStyle) && !hasContainment(style);
  };
  let skipUntil: Element | null | undefined;
  for (let node: Element | null = element; node && right > left && bottom > top; node = node.parentElement) {
    if (node === skipUntil) skipUntil = undefined;
    const style = getComputedStyle(node);
    const canClip = skipUntil === undefined && (includeOwnClip || node !== element)
      && style.display !== "inline" && style.display !== "contents";
    const overflowClips = canClip && (style.overflowX !== "visible" || style.overflowY !== "visible") && !usesViewportClip(node, style);
    // Paint containment clips separately from overflow, including on the root.
    const paintClips = canClip && (style.contentVisibility !== "visible" || /\b(?:paint|content|strict)\b/u.test(style.contain));
    const clipMode = (overflow: string) => {
      if (overflowClips && overflow !== "visible" && overflow !== "clip") return "scrollport";
      if (paintClips || (overflowClips && overflow === "clip")) return "paint";
      return undefined;
    };
    const horizontal = clipMode(style.overflowX);
    const vertical = clipMode(style.overflowY);
    if (horizontal || vertical) {
      const bounds = node.getBoundingClientRect();
      const html = node instanceof HTMLElement ? node : null;
      const sx = html?.offsetWidth ? bounds.width / html.offsetWidth : 1;
      const sy = html?.offsetHeight ? bounds.height / html.offsetHeight : 1;
      const viewportMetrics = node === root || (node === document.body && document.compatMode === "BackCompat");
      // Chromium clips root paint containment at the padding box. Clip
      // margins only change the clipping box of the non-root containers.
      const margin = node === root ? "" : style.overflowClipMargin;
      const paintMargin = Number(/([\d.]+)px$/.exec(margin)?.[1] ?? 0);
      const interval = (mode: "paint" | "scrollport", origin: number, size: number, scale: number,
        clientOffset: number, clientSize: number, borderBefore: string, borderAfter: string,
        paddingBefore: string, paddingAfter: string): [number, number] => {
        // The root and quirks-mode body may return viewport sizes from clientWidth/Height.
        if (mode === "scrollport" && !viewportMetrics) {
          return [origin + clientOffset * scale, origin + (clientOffset + clientSize) * scale];
        }
        const borderBox = mode === "paint" && margin.includes("border-box");
        const contentBox = mode === "paint" && margin.includes("content-box");
        const start = borderBox ? 0 : (parseFloat(borderBefore) || 0) + (contentBox ? parseFloat(paddingBefore) || 0 : 0);
        const end = borderBox ? 0 : (parseFloat(borderAfter) || 0) + (contentBox ? parseFloat(paddingAfter) || 0 : 0);
        const extra = mode === "paint" ? paintMargin : 0;
        return [origin + (start - extra) * scale, origin + size - (end - extra) * scale];
      };
      if (horizontal) {
        const [start, end] = interval(horizontal, bounds.left, bounds.width, sx, html?.clientLeft ?? 0, html?.clientWidth ?? bounds.width,
          style.borderLeftWidth, style.borderRightWidth, style.paddingLeft, style.paddingRight);
        left = Math.max(left, start);
        right = Math.min(right, end);
      }
      if (vertical) {
        const [start, end] = interval(vertical, bounds.top, bounds.height, sy, html?.clientTop ?? 0, html?.clientHeight ?? bounds.height,
          style.borderTopWidth, style.borderBottomWidth, style.paddingTop, style.paddingBottom);
        top = Math.max(top, start);
        bottom = Math.min(bottom, end);
      }
    }
    // Positioned boxes can escape the overflow of ancestors between them
    // and the box that establishes their position. Null means the viewport.
    if (skipUntil === undefined && node instanceof HTMLElement && (style.position === "absolute" || style.position === "fixed")) {
      skipUntil = node.offsetParent;
    }
  }
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : undefined;
}

export function intersectsVisibleRect(rect: DOMRect, element: Element, clip?: CaptureRect | null, includeOwnClip = true, entire = false): boolean {
  const part = clippedRect(rect, element, clip, includeOwnClip);
  return !!part && (!entire || (part.x <= rect.left + 0.5 && part.y <= rect.top + 0.5
    && part.x + part.width >= rect.right - 0.5 && part.y + part.height >= rect.bottom - 0.5));
}
