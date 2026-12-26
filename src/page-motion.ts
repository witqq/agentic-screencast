import type { PageEvent, PageMoment } from "./page.js";
import type { PagePoint, Placement } from "./page-layers.js";
import { followSubject, poseAt, type CameraKey } from "./subject-camera.js";

export type PageInterval = PageMoment | string;
export interface Trajectory {
  /** Height above the straight line at half travel in parent units. Use a negative value to dip. */
  arc?: number;
  ease?: "linear" | "smooth";
}
/** Arc and easing apply to the leg arriving at this point. */
export interface PathPoint extends PagePoint, Trajectory { at: number | string }
export type Contact = PagePoint | ((time: number) => PagePoint);
export interface Transfer extends PagePoint { owner: "from" | "flight" | "to"; progress: number }
export interface Reaction {
  during: PageInterval;
  kind: "jump" | "nod" | "flinch" | "shake";
  /** Radians for nod, parent units otherwise. Negative values reverse direction. */
  amount?: number;
  /** Preparation before the interval and follow-through after it, in seconds. */
  lead?: number;
  settle?: number;
}
export interface Acting {
  /** Amplitude of vertical movement in parent units. Omit to hold still between reactions. */
  breath?: number;
  /** Breathing speed, overall amplitude and breathing phase shift in seconds. */
  pace?: number;
  energy?: number;
  offset?: number;
  reactions?: readonly Reaction[];
}
export interface EyeMotion {
  /** Local pupil offset. Supply an interval to ease from neutral. */
  look?: PagePoint;
  during?: PageInterval;
  /** Blink starts and duration in seconds. Set closed in [0,1] for a manual override. */
  blinks?: readonly (number | string)[];
  duration?: number;
  closed?: number;
}
/** Hold this opening (0 closed, 1 fully open) from start up to but excluding end.
 * Both times are in seconds relative to the start of the event. */
export interface MouthCorrection extends PageMoment { open: number }

/** Sample the presentation clock directly. A paused or rewound source does not stop other actions. */
export function pageMotion(moment: (name: string) => PageMoment, events: ReadonlyMap<string, PageEvent>) {
  function finite(...values: number[]) {
    if (!values.every(Number.isFinite)) throw new RangeError("Expected finite motion parameters");
  }
  function unit(n: number) {
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new RangeError("Expected a value in [0,1]");
    return n;
  }
  function startAt(at: number | string) {
    const start = typeof at === "string" ? moment(at).start : at;
    finite(start);
    return start;
  }
  function interval(during: PageInterval) {
    const span = typeof during === "string" ? moment(during) : during;
    finite(span.start, span.end);
    if (span.end <= span.start) throw new RangeError("Expected increasing page times");
    return span;
  }
  function pointAt(contact: Contact, time: number): PagePoint {
    const { x, y } = typeof contact === "function" ? contact(time) : contact;
    finite(x, y);
    return { x, y };
  }
  const ease = (u: number) => u * u * (3 - 2 * u);
  const progress = (t: number, { start, end }: PageMoment) => Math.max(0, Math.min(1, (t - start) / (end - start)));
  // Subtracting a scene offset can put an exact decimal cut just before the boundary.
  const tolerance = ({ start, end }: PageMoment) => Number.EPSILON * Math.max(Math.abs(start), Math.abs(end));
  /** Divide the interval equally among preloaded frames or states. Hold the first and last outside it. */
  function sequence<T>(t: number, during: PageInterval, frames: readonly T[]): T {
    finite(t);
    const span = interval(during);
    if (!Array.isArray(frames) || !frames.length) throw new RangeError("Expected at least one frame in the sequence");
    const index = Math.floor(progress(t + tolerance(span), span) * frames.length);
    return frames[Math.min(index, frames.length - 1)];
  }
  function travel(a: PagePoint, b: PagePoint, progress: number, shape: Trajectory): PagePoint {
    const arc = shape.arc ?? 0;
    finite(arc);
    if (shape.ease !== undefined && shape.ease !== "linear" && shape.ease !== "smooth")
      throw new RangeError("Expected linear or smooth travel");
    const q = shape.ease === "smooth" ? ease(progress) : progress;
    return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q - 4 * arc * q * (1 - q) };
  }
  /** One position to draw. Follow the holder outside the flight, sampling moving hands at contact. */
  function transfer(t: number, during: PageInterval, from: Contact, to: Contact, shape: Trajectory = {}): Transfer {
    finite(t);
    const span = interval(during);
    if (t < span.start) return { ...pointAt(from, t), owner: "from", progress: 0 };
    if (t >= span.end) return { ...pointAt(to, t), owner: "to", progress: 1 };
    const q = progress(t, span);
    return { ...travel(pointAt(from, span.start), pointAt(to, span.end), q, shape), owner: "flight", progress: q };
  }
  function path(t: number, keys: readonly PathPoint[]): PagePoint {
    finite(t);
    if (!keys.length) throw new Error("Missing path points");
    const times = keys.map(k => startAt(k.at));
    for (const [i, k] of keys.entries()) {
      finite(k.x, k.y);
      if (i && times[i] <= times[i - 1]) throw new RangeError("Expected increasing path times");
    }
    const i = times.findIndex(at => at > t);
    if (i <= 0) return pointAt(keys.at(i)!, t);
    return travel(keys[i - 1], keys[i], (t - times[i - 1]) / (times[i] - times[i - 1]), keys[i]);
  }
  /** Delay a secondary part and carry it past a stop. Settles exactly after two lags.
   * The supplied path must be seekable and include the constant pose before its first movement. */
  function inertia(t: number, at: (time: number) => PagePoint, lag = .12, amount = 1): PagePoint {
    finite(t, lag, amount);
    if (lag < 0) throw new RangeError("Expected nonnegative lag");
    const now = pointAt(at, t);
    if (!lag || !amount) return now;
    const before = pointAt(at, Math.max(0, t - lag)), earlier = pointAt(at, Math.max(0, t - 2 * lag));
    const axis = (k: keyof PagePoint) => now[k] + amount * (before[k] - now[k] + .35 * (before[k] - earlier[k]));
    return { x: axis("x"), y: axis("y") };
  }
  /** Add breathing and any simultaneous reactions to an author's placement, without mutating it. */
  function act<T extends Placement>(t: number, base: T, motion: Acting | false): Omit<T, "x" | "y" | "angle"> & Placement {
    if (!motion) return base;
    const { breath = 0, pace = 1, energy = 1, offset = 0, reactions = [] } = motion;
    finite(t, breath, pace, energy, offset);
    if (pace < 0 || energy < 0) throw new RangeError("Expected nonnegative pace and energy");
    if (!energy) return base;
    let dx = 0, dy = -breath * Math.sin((t + offset) * Math.PI * pace), da = 0;
    for (const { during, kind, amount, lead = 0, settle = 0 } of reactions) {
      const { start, end } = interval(during);
      finite(lead, settle, amount ?? 0);
      if (lead < 0 || settle < 0) throw new RangeError("Expected nonnegative reaction lead and settle");
      if (t < start - lead || t >= end + settle) continue;
      // Every part meets its neighbour at zero displacement, including an omitted lead or settle.
      const q = (t - start) / (end - start);
      const tail = t >= end ? (t - end) / settle : 0;
      const pulse = t < start ? -.22 * Math.sin(Math.PI * (t - start + lead) / lead)
        : t >= end ? -.3 * Math.sin(3 * Math.PI * tail) * (1 - tail) ** 2
        : Math.sin(Math.PI * q);
      switch (kind) {
        case "nod": da += pulse * (amount ?? .11); break;
        case "jump": dy -= pulse * (amount ?? 16); break;
        case "flinch": dx -= pulse * (amount ?? 9); break;
        case "shake": dx += pulse * (amount ?? 6) * (q >= 0 && q <= 1 ? Math.cos(4 * Math.PI * q) : 1); break;
        default: throw new Error("Unknown reaction: " + kind);
      }
    }
    return { ...base, x: base.x + dx * energy, y: base.y + dy * energy, angle: (base.angle ?? 0) + da * energy };
  }
  function eyes(t: number, motion: EyeMotion | false): PagePoint & { closed: number } {
    if (!motion) return { x: 0, y: 0, closed: 0 };
    const { look = { x: 0, y: 0 }, blinks = [], duration = .16 } = motion;
    finite(t, duration, look.x, look.y);
    if (duration <= 0) throw new RangeError("Expected positive blink duration");
    const q = motion.during === undefined ? 1 : ease(progress(t, interval(motion.during)));
    let closed = 0;
    for (const at of blinks) {
      const u = (t - startAt(at)) / duration;
      if (u >= 0 && u < 1) closed = Math.max(closed, Math.sin(Math.PI * u) ** 2);
    }
    return { x: q * look.x, y: q * look.y, closed: unit(motion.closed ?? closed) };
  }
  /** Use a fixed opening or ordered, non-overlapping corrections within the event.
   * Uncorrected samples follow the event's 50 Hz amplitude envelope, or zero without audio. */
  function mouth(t: number, id: string, override?: number | readonly MouthCorrection[]): number {
    finite(t);
    const event = events.get(id);
    if (!event) throw new Error("Unknown mouth event: " + id);
    if (typeof override === "number") return unit(override);
    const { start, end, levels } = event;
    if (override !== undefined) {
      if (!Array.isArray(override)) throw new TypeError("Expected an opening or a list of corrections for " + id);
      const age = t - start + tolerance(event);
      let previousEnd = 0, opening: number | undefined;
      for (const [i, correction] of override.entries()) {
        if (!correction || ![correction.start, correction.end, correction.open].every(Number.isFinite) ||
            correction.start < previousEnd || correction.end <= correction.start ||
            correction.end > end - start + tolerance(event) || correction.open < 0 || correction.open > 1)
          throw new RangeError(`Mouth correction ${i} for ${id}: use ordered, non-overlapping intervals within the event and open in [0,1]`);
        if (age >= correction.start && age < correction.end) opening = correction.open;
        previousEnd = correction.end;
      }
      if (opening !== undefined && t >= start && t < end) return opening;
    }
    if (!levels?.length || t < start || t >= end) return 0;
    const sample = (t - start) * 50, i = Math.floor(sample);
    const a = unit(levels[i] ?? 0), b = unit(levels[i + 1] ?? a);
    return a + (b - a) * (sample - i);
  }
  /** Project a normalised footage camera into layer coordinates. Depth zero pins a layer to the screen. */
  function camera(t: number, keys: readonly CameraKey[], size: { width: number; height: number }, depth = 1) {
    const { width, height } = size;
    finite(width, height, depth);
    if (width <= 0 || height <= 0 || depth < 0) throw new RangeError("Invalid camera size or depth");
    const { x, y, zoom } = poseAt(keys, t);
    const scale = zoom ** depth;
    return { x: width / 2, y: height / 2, scale,
      pivot: { x: width * (.5 + (x - .5) * depth), y: height * (.5 + (y - .5) * depth) } };
  }
  return { sequence, transfer, path, inertia, act, eyes, mouth, camera, followSubject };
}
