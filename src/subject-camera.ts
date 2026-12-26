import { fitScale } from "./camera.js";

/** Centre and extent as fractions of the source frame, at source time t in seconds. */
export interface SubjectPoint { t: number; x: number; y: number; w: number; h: number }
export type CameraKey = [time: number, x: number, y: number, zoom: number];

/** Keep a moving subject framed while ignoring isolated tracking glitches and small tremors. */
export function followSubject(points: readonly SubjectPoint[], {
  from, to, fill = 0.64, maxZoom = 2.4,
}: { from: number; to: number; fill?: number; maxZoom?: number }): CameraKey[] {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (![from, to, fill, maxZoom].every(Number.isFinite) || from < 0 || from >= to ||
      fill <= 0 || fill > 1 || maxZoom < 1) throw new RangeError("Invalid camera interval or zoom");

  const path = points.filter(p => p.t >= from && p.t <= to).sort((a, b) => a.t - b.t);
  const wide = (t: number): CameraKey => [t, 0.5, 0.5, 1];
  if (!path.length) return [wide(from), wide(to)];
  const keys: CameraKey[] = [];
  for (const [i, point] of path.entries()) {
    const { t, x, y, w, h } = point;
    const a = path[i - 1], b = path[i + 1];
    if (a?.t === t || ![x, y, w, h].every(n => Number.isFinite(n) && n >= 0 && n <= 1) || !w || !h)
      throw new RangeError(`Invalid or duplicate subject observation at ${t}s`);
    // A three-sample median rejects a single jump without delaying sustained travel.
    const median = (axis: "x" | "y" | "w" | "h") => a && b
      ? clamp(point[axis], Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])) : point[axis];
    const width = median("w");
    const target = clamp(Math.min(fill / width, fitScale(width, median("h"))), 1, maxZoom);
    const last = keys.at(-1);
    const zoom = last && Math.abs(target / last[3] - 1) < 0.03 ? last[3] : target;
    const half = 0.5 / zoom;
    const centre = (v: number, before = v) =>
      clamp(Math.abs(v - before) * zoom < 0.015 ? before : v, half, 1 - half);
    keys.push([t, centre(median("x"), last?.[1]), centre(median("y"), last?.[2]), zoom]);
  }

  // Leave a wide establishing view when there is time to travel. Otherwise
  // hold the nearest observation right through the cut.
  const first = keys[0], last = keys.at(-1)!;
  const move = 0.75;
  if (first[0] > from) {
    if (first[0] - from > move) keys.unshift(wide(first[0] - move));
    keys.unshift(first[0] - from >= move ? wide(from) : [from, first[1], first[2], first[3]]);
  }
  if (last[0] < to) {
    if (to - last[0] > move) keys.push(wide(last[0] + move));
    keys.push(to - last[0] >= move ? wide(to) : [to, last[1], last[2], last[3]]);
  }
  return keys;
}

/** Interpolate edited or generated keys in increasing time order, holding the end poses. */
export function poseAt(keys: readonly CameraKey[], t: number): { x: number; y: number; zoom: number } {
  if (!keys.length || !Number.isFinite(t)) throw new RangeError("Expected camera keys and a finite time");
  for (const [i, key] of keys.entries()) {
    if (!key.every(Number.isFinite) || key[3] <= 0 || (i && key[0] <= keys[i - 1][0]))
      throw new RangeError("Expected increasing camera times and positive zoom");
  }
  const end = keys.findIndex(k => k[0] >= t);
  if (end <= 0) {
    const [, x, y, zoom] = keys.at(end)!;
    return { x, y, zoom };
  }
  const a = keys[end - 1], b = keys[end], duration = b[0] - a[0];
  const u = (t - a[0]) / duration;
  // Monotone cubic Hermite: keep velocity across successive moves, come
  // to rest on direction changes, and never overshoot a measured centre.
  const interpolate = (axis: 1 | 2 | 3) => {
    const slope = (p: CameraKey, q: CameraKey) => (q[axis] - p[axis]) / (q[0] - p[0]);
    const speed = slope(a, b);
    const tangent = (other: number) => speed * other > 0 ? 2 * speed * other / (speed + other) : 0;
    const left = end > 1 ? tangent(slope(keys[end - 2], a)) : 0;
    const right = end + 1 < keys.length ? tangent(slope(b, keys[end + 1])) : 0;
    return a[axis] + (b[axis] - a[axis]) * u * u * (3 - 2 * u)
      + duration * u * (1 - u) * ((1 - u) * left - u * right);
  };
  return { x: interpolate(1), y: interpolate(2), zoom: interpolate(3) };
}
