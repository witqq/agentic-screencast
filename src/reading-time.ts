import { overlapFrames, transitionWindow } from "./assemble.js";
import type { Transition } from "./transition.js";

export interface Interval { start: number; end: number }

/** Scene-local seconds. Gaps describe the authored beat track, including silent cues. */
export function readingTime(length: number | {frames: number} | undefined, spans: readonly Interval[], fps: number,
  incoming?: Transition, outgoing?: Transition) {
  // Receipts round scene endpoints to milliseconds. The frame count is exact.
  const duration = typeof length === "object" ? length.frames / fps : length;
  if (duration === undefined) return { status: "unknown-duration" as const };
  // At local zero the incoming window ends inside this scene. For a joint cut
  // its negative part belongs to the previous scene. For an overlap both pay.
  const enter = incoming ? transitionWindow(incoming, fps, 0).end : 0;
  const leave = outgoing ? overlapFrames(outgoing, fps) / fps - transitionWindow(outgoing, fps, 0).at : 0;
  const start = Math.min(duration, enter);
  const end = Math.max(start, duration - leave);
  const gaps: Interval[] = [];
  const clipped: string[] = [];
  let cursor = start;
  const seconds = (n: number) => Number(n.toFixed(6));
  function gap(until: number) {
    if (seconds(until) > seconds(cursor)) gaps.push({ start: seconds(cursor), end: seconds(until) });
  }
  for (const [i, beat] of spans.entries()) {
    if (seconds(beat.start) < seconds(start) || seconds(beat.end) > seconds(end)) clipped.push(`b${i + 1}`);
    gap(Math.min(beat.start, end));
    cursor = Math.max(cursor, beat.end);
  }
  gap(end);
  return { status: "known" as const, start: seconds(start), end: seconds(end), gaps, clipped };
}
