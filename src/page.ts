import { directScene, type ScenePhase, type SceneInstant } from "./direction.js";
export type { ListingCue } from "./linked-code.js";
export type { ScenePhase, SceneInstant, DirectionSample } from "./direction.js";
/** These functions also run in the standalone browser stage. Keep each self-contained. */
export interface PageRect { x: number; y: number; width: number; height: number }
export interface PageMoment { start: number; end: number }
export interface AuthoredPageTimeline {
  readonly duration: number;
  moment(name: string): PageMoment;
  progress(t: number, from: string | number, to?: string | number): number;
  direct<T>(time:number, phases:readonly ScenePhase<T>[], paint?: (instant:SceneInstant<T>)=>void): SceneInstant<T>;
  frame: typeof frameSubjects;
  project: typeof projectRect;
}

/** A common source crop for all states, optionally centred on a fixed landmark. */
export function frameSubjects(boxes: readonly PageRect[], output: Pick<PageRect, "width" | "height">,
  padding = 0, anchor?: Pick<PageRect, "x" | "y">): PageRect {
  const ratio = output.width / output.height;
  if (!boxes.length || ![output.width, output.height, ratio].every(v => Number.isFinite(v) && v > 0)
    || !Number.isFinite(padding) || padding < 0) throw new RangeError("Invalid frame dimensions");
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const b of boxes) {
    if (!(b.width > 0 && b.height > 0)) throw new RangeError("Empty subject");
    left = Math.min(left, b.x); top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height);
  }
  const { x, y } = anchor ?? { x: (left + right) / 2, y: (top + bottom) / 2 };
  const half = Math.max(Math.max(right - x, x - left) + padding, (Math.max(bottom - y, y - top) + padding) * ratio);
  const height = 2 * half / ratio;
  if (![x, y, 2 * half, height].every(Number.isFinite)) throw new RangeError("Invalid subject or anchor");
  return { x: x - half, y: y - height / 2, width: 2 * half, height };
}

/** Map the visible part from a crop to a destination rectangle, or null when fully outside. */
export function projectRect(box: PageRect, crop: PageRect, output: PageRect): PageRect | null {
  for (const r of [box, crop, output]) {
    if (![r.x, r.y, r.width, r.height, r.x + r.width, r.y + r.height].every(Number.isFinite)
      || r.width <= 0 || r.height <= 0) throw new RangeError("Invalid projection rectangle");
  }
  const x = Math.max(crop.x, box.x), y = Math.max(crop.y, box.y);
  const w = Math.min(crop.x + crop.width, box.x + box.width) - x;
  const h = Math.min(crop.y + crop.height, box.y + box.height) - y;
  if (w <= 0 || h <= 0) return null;
  const sx = output.width / crop.width, sy = output.height / crop.height;
  return { x: output.x + (x - crop.x) * sx, y: output.y + (y - crop.y) * sy, width: w * sx, height: h * sy };
}

export function createPageTimeline(duration: number, resolve?: (name: string) => PageMoment | undefined): AuthoredPageTimeline {
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError("Invalid scene duration");
  function moment(name: string): PageMoment {
    const m = resolve?.(name);
    if (!name || !m || !Number.isFinite(m.start) || !Number.isFinite(m.end) || m.start > m.end) {
      throw new Error(`Missing or ambiguous authored page moment: ${name}`);
    }
    return m;
  }
  return {
    direct(time, phases, paint) { return directScene(time, duration, moment, phases, paint); },
    duration, moment, frame: frameSubjects, project: projectRect,
    progress(t, from, to) {
      const first = typeof from === "number" ? { start: from, end: duration } : moment(from);
      const end = to === undefined ? first.end : typeof to === "number" ? to : moment(to).start;
      if (![t, first.start, end].every(Number.isFinite) || end <= first.start) throw new RangeError("Expected increasing page times");
      return Math.max(0, Math.min(1, (t - first.start) / (end - first.start)));
    },
  };
}
