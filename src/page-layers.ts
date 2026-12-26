import type { PageRect } from "./page.js";

export interface PagePoint { x: number; y: number }
export interface Placement extends PagePoint {
  /** The local point that lands at (x, y). Defaults to the top left. */
  pivot?: PagePoint;
  anchors?: Readonly<Record<string, PagePoint>>;
  /** Clockwise radians. Local scale and horizontal reflection precede rotation. */
  angle?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  /** Off-diagonal coefficients of the local matrix. shearY moves y per unit x, shearX moves x per unit y. */
  shearX?: number;
  shearY?: number;
  mirror?: boolean;
  opacity?: number;
  /** SVG path data in local units. Canvas layers also accept Path2D. */
  mask?: string | Path2D;
}
export interface Sprite {
  image: CanvasImageSource;
  /** Left, top, width, height on the source sheet, including transparent margins. */
  crop?: readonly [number, number, number, number];
  /** Pivot, anchors and mask use pixels from the top left of this crop. */
  pivot?: PagePoint;
  anchors?: Placement["anchors"];
  mask?: Placement["mask"];
}
export interface PageLight extends PagePoint { radius: number; color: string; opacity?: number }

/** One local-to-parent transform for contacts, DOM, cropped artwork and freehand drawing. */
export function pageLayers() {
  type Matrix = [number, number, number, number, number, number];
  function matrix(p: Placement): Matrix {
    const { angle = 0, scale = 1, pivot = { x: 0, y: 0 } } = p;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const sx = p.scaleX ?? 1, sy = p.scaleY ?? 1, hx = p.shearX ?? 0, hy = p.shearY ?? 0;
    const horizontal = p.mirror ? -scale : scale;
    const a = horizontal * (sx * cos - hy * sin), b = horizontal * (sx * sin + hy * cos);
    const c = scale * (hx * cos - sy * sin), d = scale * (hx * sin + sy * cos);
    const m: Matrix = [a, b, c, d, p.x - a * pivot.x - c * pivot.y, p.y - b * pivot.x - d * pivot.y];
    if (!m.every(Number.isFinite)) throw new RangeError("Invalid layer transform");
    return m;
  }
  function apply([a, b, c, d, e, f]: Matrix, p: PagePoint): PagePoint {
    if (![p.x, p.y].every(Number.isFinite)) throw new RangeError("Invalid point");
    return { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f };
  }
  function anchor(p: Placement, local: string | PagePoint): PagePoint {
    if (typeof local !== "string") return apply(matrix(p), local);
    if (!p.anchors || !Object.hasOwn(p.anchors, local)) throw new Error("Missing anchor: " + local);
    return apply(matrix(p), p.anchors[local]);
  }
  function box(m: Matrix, { x, y, width, height }: PageRect): PageRect {
    if (!(width > 0 && height > 0)) throw new RangeError("Empty rectangle");
    const corners = [apply(m, { x, y }), apply(m, { x: x + width, y }),
      apply(m, { x, y: y + height }), apply(m, { x: x + width, y: y + height })];
    const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }
  /** Axis-aligned extent before clipping or occlusion. */
  function bounds(p: Placement, rect: PageRect): PageRect { return box(matrix(p), rect); }
  function opacity(value = 1) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError("Expected opacity in [0,1]");
    return value;
  }
  /** Place an already laid out layer. The transform starts at the element's own layout origin. */
  function place(node: HTMLElement, p: Placement): void {
    if (p.mask !== undefined && typeof p.mask !== "string") throw new Error("Use SVG path data for a DOM mask");
    Object.assign(node.style, {
      transformOrigin: "0 0", transform: "matrix(" + matrix(p).join(",") + ")",
      opacity: String(opacity(p.opacity)), clipPath: p.mask ? "path(" + JSON.stringify(p.mask) + ")" : "",
    });
  }
  /** Draw in local coordinates, restoring the outer transform, clip and opacity on exit. */
  function layer(ctx: CanvasRenderingContext2D, p: Placement, paint: (ctx: CanvasRenderingContext2D) => void): void {
    ctx.save();
    try {
      ctx.transform(...matrix(p));
      ctx.globalAlpha *= opacity(p.opacity);
      if (p.mask) ctx.clip(typeof p.mask === "string" ? new Path2D(p.mask) : p.mask);
      paint(ctx);
    } finally { ctx.restore(); }
  }
  /** Reuse a named sprite from an ordinary object. Placement can override its local geometry. */
  function pose(sprite: Sprite, p: Placement): Sprite & Placement {
    if (!sprite?.image) throw new Error("Missing sprite image");
    if (sprite.crop) {
      const [x, y, width, height] = sprite.crop;
      if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0)
        throw new RangeError("Invalid sprite crop");
    }
    return { ...sprite, ...p };
  }
  function draw(ctx: CanvasRenderingContext2D, sprite: Sprite & Placement): void {
    layer(ctx, sprite, () => {
      const { image, crop } = sprite;
      if (crop) ctx.drawImage(image, ...crop, 0, 0, crop[2], crop[3]);
      else ctx.drawImage(image, 0, 0);
    });
  }
  /** Paint a radial light on Canvas or set the background of a dedicated HTML layer. */
  function light(target: CanvasRenderingContext2D | HTMLElement, spec: PageLight): void {
    const { x, y, radius, color } = spec, amount = opacity(spec.opacity);
    if (![x, y, radius].every(Number.isFinite) || radius <= 0 || !color?.trim())
      throw new RangeError("Invalid radial light");
    if ("style" in target) {
      target.style.backgroundImage = `radial-gradient(circle ${radius}px at ${x}px ${y}px, ${color}, transparent)`;
      target.style.opacity = String(amount);
      return;
    }
    const glow = target.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, color);
    // Canvas interpolates unpremultiplied channels. Fade the source colour itself to avoid a dark rim.
    glow.addColorStop(1, `rgb(from ${color} r g b / 0)`);
    target.save();
    try {
      target.globalAlpha *= amount;
      target.fillStyle = glow;
      target.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    } finally { target.restore(); }
  }
  /** Report an authored rectangle to frames. Without ctx use viewport CSS pixels.
   * With ctx, snapshot the local transform now and measure the canvas after the stage camera moves.
   * Use an axis-aligned, borderless canvas with no padding or object-fit letterboxing. */
  function track(id: string, rect: PageRect, ctx?: CanvasRenderingContext2D): void {
    if (!id?.trim()) throw new Error("Missing tracked object id");
    const m = ctx?.getTransform();
    const local = box(m ? [m.a, m.b, m.c, m.d, m.e, m.f] : [1, 0, 0, 1, 0, 0], rect);
    const canvas = ctx?.canvas;
    // Each draw is an observation. A repeated name in this frame is evidence of a possible duplicate.
    window.__scObjects?.push({
      id,
      get box() {
        if (!canvas) return local;
        const r = canvas.getBoundingClientRect();
        const sx = r.width / canvas.width, sy = r.height / canvas.height;
        return { x: r.x + sx * local.x, y: r.y + sy * local.y, width: sx * local.width, height: sy * local.height };
      },
    });
  }
  return { anchor, bounds, place, layer, pose, draw, light, track };
}
