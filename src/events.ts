import { statSync } from "node:fs";
import { resolve } from "node:path";
import { cueSamples, RATE, type Sfx } from "./mix.js";
import type { PageEvent, PageMoment } from "./page.js";
import { anchorSeconds } from "./spotlight.js";

type Anchor = number | string;
type Caption = { group?: string; text?: string; start?: Anchor; end?: Anchor };
type Take = Pick<Sfx, "file" | "from" | "length" | "gain" | "fadeOut">;
export type SceneEvent = {
  id: string;
  at: Anchor;
  speaker?: string;
  text?: string;
  caption?: false | string | Caption;
} & ({ duration: number; file?: never } | (Take & { duration?: never }));

const name = /^[a-z][a-z0-9-]*$/;
const reference = /^(@[a-z][a-z0-9-]*?|b[1-9]\d*)(\.end)?(?:\s*([+-])\s*(\d+(?:\.\d+)?|\.\d+))?$/;
const text = { type: "string", pattern: "\\S" };
const second = { type: "number", minimum: 0, maximum: 600 };
const anchor = { anyOf: [second, { type: "string", pattern: reference.source }] };
const caption = { type: "object", additionalProperties: false, properties: { text, group: text, start: anchor, end: anchor } };
const recording = {
  file: { type: "string", pattern: "^(?![a-zA-Z][a-zA-Z0-9+.-]*:|[\\\\/]{2}).*\\.[Ww][Aa][Vv]$" },
  from: { type: "number", minimum: 0, maximum: 3600 },
  length: { type: "number", minimum: 0.02, maximum: 600 },
  gain: { type: "number", minimum: -30, maximum: 12 },
  fadeOut: { type: "number", minimum: 0, maximum: 30 },
};
const fields = {
  id: { type: "string", pattern: name.source }, at: anchor, speaker: text, text,
  caption: { anyOf: [{ const: false }, text, caption] },
};
export const eventSchema = {
  description: "Scene playback seconds, @event or @moment, or bN. Append .end and/or a signed offset. Playback continues while a source clip is paused.",
  oneOf: [
    { type: "object", additionalProperties: false, required: ["id", "at", "duration"],
      properties: { ...fields, duration: { type: "number", exclusiveMinimum: 0, maximum: 600 } } },
    { type: "object", additionalProperties: false, required: ["id", "at", "file"],
      properties: { ...fields, ...recording } },
  ],
};

const nonempty = (value: unknown) => typeof value === "string" && value.trim().length > 0;
function validAnchor(value: unknown) {
  return typeof value === "number" ? value >= second.minimum && value <= second.maximum :
    typeof value === "string" && reference.test(value);
}

export function parseEvents(json: string, note?: (anchor: unknown) => void): SceneEvent[] {
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list)) throw new Error("events must be a JSON array");
  return list.map((item, index) => {
    const where = "events[" + index + "]";
    if (!item || typeof item !== "object" || Array.isArray(item) ||
      typeof item.id !== "string" || !name.test(item.id)) throw new Error(where + " needs a lowercase id");
    const what = "event " + item.id;
    for (const key of Object.keys(item)) {
      if (!Object.hasOwn(fields, key) && !Object.hasOwn(recording, key) && key !== "duration")
        throw new Error(what + ": unknown field " + key);
    }
    const check = (at: unknown) => {
      if (!validAnchor(at)) throw new Error(what + ": expected playback seconds, @id or bN with optional .end and offset");
      note?.(at);
    };
    check(item.at);
    if (item.speaker !== undefined && !nonempty(item.speaker) || item.text !== undefined && !nonempty(item.text))
      throw new Error(what + ": expected nonempty speaker or text");
    if (item.file === undefined) {
      if (typeof item.duration !== "number" || !(item.duration > 0 && item.duration <= second.maximum))
        throw new Error(what + ": use duration in (0, 600] or a local WAV file");
      for (const key of Object.keys(recording)) if (Object.hasOwn(item, key))
        throw new Error(what + ": " + key + " requires a WAV file");
    } else {
      if (typeof item.file !== "string" || !new RegExp(recording.file.pattern).test(item.file) || item.duration !== undefined)
        throw new Error(what + ": expected a local WAV file, use length to trim instead of duration");
      for (const key of ["from", "length", "gain", "fadeOut"] as const) {
        const value = item[key], { minimum, maximum } = recording[key];
        if (value !== undefined && (typeof value !== "number" || value < minimum || value > maximum))
          throw new Error(what + ": " + key + " outside " + minimum + "…" + maximum);
      }
      if (item.length !== undefined && item.fadeOut > item.length)
        throw new Error(what + ": fadeOut exceeds the trimmed duration");
    }
    const c = item.caption;
    if (c !== undefined && c !== false && !nonempty(c)) {
      if (!c || typeof c !== "object" || Array.isArray(c)) throw new Error(what + ": expected caption text, object or false");
      for (const key of Object.keys(c)) {
        if (!Object.hasOwn(caption.properties, key)) throw new Error(what + ": unknown caption field " + key);
        if (key === "start" || key === "end") check(c[key]);
        else if (!nonempty(c[key])) throw new Error(what + ": expected nonempty caption " + key);
      }
    }
    return item as SceneEvent;
  });
}

type Timing = { starts: number[]; ends: number[] };
type Scene = { eventCues?: SceneEvent[]; beats: { moment?: string }[] };
type Lookup = (name: string) => PageMoment | undefined;

function lookupTime(match: RegExpExecArray, lookup: Lookup, used?: (id: string) => void) {
  const at = match[0];
  // A hyphenated id such as part-2 can also spell an offset. Require an
  // explicit space before '-' if both names are in use.
  const exact = match[3] === "-" && !match[2] && name.test(at.slice(1)) ? lookup(at.slice(1)) : undefined;
  const moment = lookup(match[1]!.slice(1));
  if (exact && moment) throw new Error("Ambiguous anchor " + at + ". Use a space before the offset or append +0 to the id.");
  if (exact) { used?.(at.slice(1)); return exact.start; }
  if (!moment) return undefined;
  used?.(match[1]!.slice(1) + (match[2] ?? ""));
  const base = match[2] ? moment.end : moment.start;
  return base + (match[3] === "-" ? -1 : 1) * Number(match[4] ?? 0);
}

function namedTime(at: string, lookup: Lookup, used?: (id: string) => void) {
  const match = reference.exec(at);
  if (!match) throw new Error("Invalid event anchor " + at);
  const time = lookupTime(match, lookup, used);
  if (time === undefined) throw new Error("Unknown event anchor " + at);
  return time;
}

// A frame name can also refer to a narration moment or a recording mark.
export function frameEventTime(at: string, events: PageEvent[]) {
  const match = reference.exec(at);
  if (!match || !at.startsWith("@")) return undefined;
  const time = lookupTime(match, id => events.find(event => event.id === id));
  return time === undefined ? undefined : checked(time, at);
}

function checked(second: number, where: string, forecast = false) {
  if (!Number.isFinite(second) || (!forecast && (second < -1e-9 || second > 600 + 1e-9)))
    throw new Error(where + ": expected scene time in 0…600 seconds");
  return Number(second.toFixed(9));
}

export function sfxTime(at: string, events: PageEvent[], timing: Timing, duration: number) {
  return at.startsWith("@")
    ? checked(namedTime(at, id => events.find(event => event.id === id)), "sfx " + at)
    : anchorSeconds(at, timing.starts, duration, timing.ends);
}

// Parsing, lint and stage preparation can all inspect the same take in
// one process. Keep only the small envelope, never the decoded samples.
type Measurement = { duration: number; levels: number[] };
const measurements = new Map<string, Measurement>();
export function measureCue(cue: Take, directory: string, input: "wav" | "local", where: string) {
  const file = resolve(directory, cue.file);
  try {
    const stat = statSync(file, { bigint: true });
    if (!stat.isFile()) throw new Error("Expected a regular file");
    const key = JSON.stringify([file, String(stat.ino), String(stat.ctimeNs), String(stat.size), input, cue.from, cue.length, cue.fadeOut]);
    const cached = measurements.get(key);
    if (cached) return cached;
    const samples = cueSamples({ ...cue, file }, input);
    const levels = [];
    let peak = 0;
    const block = 2 * RATE / 50;
    for (let i = 0; i < samples.length; i += block) {
      let sum = 0;
      const stop = Math.min(i + block, samples.length);
      for (let j = i; j < stop; j++) sum += samples[j]! ** 2;
      const rms = Math.sqrt(sum / (stop - i));
      peak = Math.max(peak, rms);
      levels.push(rms);
    }
    const measured = { duration: samples.length / 2 / RATE, levels: levels.map(level => Number((level / peak).toFixed(4))) };
    if (measurements.size >= 128) measurements.delete(measurements.keys().next().value!);
    measurements.set(key, measured);
    return measured;
  } catch (error) {
    const reason = (error as Error).message;
    throw new Error(where + ": " + (reason.startsWith("Command failed") ? "Cannot decode local audio" : reason));
  }
}

/** Only the source reader and lint lack the selected recordings. Their text
 * forecast must not veto edits that can fit a real take. Stage and delivery
 * always check the full clock, including each transitive reference. */
export function resolveEvents(scene: Scene, timing: Timing, directory: string, forecast?: Set<string>,
  needsFile?: (path: string) => boolean): PageEvent[] {
  const list = scene.eventCues ?? [];
  if (!list.length) return [];
  const scheduled = new Map<string, PageMoment>();
  const cues = new Map<string, SceneEvent>();
  scene.beats.forEach(({ moment }, index) => {
    if (moment) scheduled.set(moment, { start: timing.starts[index]!, end: timing.ends[index]! });
    if (moment && index) forecast?.add(moment);
    if (moment) forecast?.add(moment + ".end");
  });
  for (const cue of list) {
    if (cues.has(cue.id) || scheduled.has(cue.id)) throw new Error("Duplicate event or narration moment " + cue.id);
    cues.set(cue.id, cue);
  }
  const resolving = new Set<string>();
  function time(at: Anchor, owner: string): number {
    if (typeof at === "number") return at;
    if (at.startsWith("@")) return namedTime(at, id => {
      const cue = cues.get(id);
      return cue ? place(cue) : scheduled.get(id);
    }, key => { if (forecast?.has(key)) forecast.add(owner); });
    const beat = Number(/^b(\d+)/.exec(at)?.[1]);
    if (!beat || beat > timing.starts.length) throw new Error("Missing event beat anchor " + at);
    if (beat > 1 || at.includes(".end")) forecast?.add(owner);
    return anchorSeconds(at, timing.starts, timing.ends.at(-1) ?? 0, timing.ends);
  }
  function place(cue: SceneEvent): PageEvent {
    const { id, speaker, text } = cue;
    const known = scheduled.get(id);
    if (known) return known as PageEvent;
    if (resolving.has(id)) throw new Error("Cyclic event anchor @" + id);
    resolving.add(id);
    const start = checked(time(cue.at, id), id, forecast?.has(id));
    if (forecast?.has(id)) forecast.add(id + ".end");
    const take = cue.file !== undefined && (!needsFile || needsFile(cue.file))
      ? measureCue(cue, directory, "wav", "event " + id) : undefined;
    // Omitted recordings still have a known start and a dependency graph.
    // A declared trim also fixes the end before the file is available.
    const length = cue.file === undefined ? cue.duration : take?.duration ?? cue.length;
    if (length === undefined) forecast?.add(id + ".end");
    const end = checked(start + (length ?? 0), id, forecast?.has(id + ".end"));
    if (length !== undefined && end <= start) throw new Error("Empty event " + id);
    const event = { id, start, end, ...(speaker && { speaker }), ...(text && { text }), ...(take && { levels: [...take.levels] }) };
    scheduled.set(id, event);
    resolving.delete(id);
    return event;
  }
  const events = list.map(place);
  const groups = new Map<string, { members: PageEvent[]; override: Caption }>();
  list.forEach((cue, index) => {
    if (cue.caption === false || (cue.caption === undefined && !cue.text)) return;
    const c: Caption = typeof cue.caption === "string" ? { text: cue.caption } : cue.caption ?? {};
    const key = c.group ? "group " + c.group : "event " + cue.id;
    const group = groups.get(key) ?? { members: [] as PageEvent[], override: {} as Caption };
    group.members.push(events[index]!);
    for (const k of ["start", "end", "text"] as const) {
      if (c[k] === undefined) continue;
      if (group.override[k] !== undefined && group.override[k] !== c[k]) throw new Error("Conflicting caption " + k + " for " + key);
      Object.assign(group.override, { [k]: c[k] });
    }
    groups.set(key, group);
  });
  for (const { members, override } of groups.values()) {
    const first = members[0]!;
    const key = first.id + ".caption";
    const pending = members.some(m => forecast?.has(m.id) || forecast?.has(m.id + ".end"));
    const start = override.start === undefined ? Math.min(...members.map(m => m.start)) : time(override.start, key);
    const end = override.end === undefined ? Math.max(...members.map(m => m.end)) : time(override.end, key);
    const predicted = forecast?.has(key) || (pending && (override.start === undefined || override.end === undefined));
    const lines = members.flatMap(m => m.text ? [m.text] : []);
    const text = override.text ?? (new Set(lines).size === 1 ? lines[0] : lines.join(" "));
    if (!text || (!predicted && end <= start)) throw new Error("Expected caption text and increasing times for " + first.id);
    first.caption = { start: checked(start, key, predicted), end: checked(end, key, predicted), text };
  }
  return events;
}

export function eventEnd(events: PageEvent[], tail: number, sounds: { at: string; length?: number }[] = [], forecast?: Set<string>) {
  const last = events.reduce((end, event) => Math.max(end, event.end + (event.levels && event.speaker ? tail : 0),
    event.caption ? event.caption.end + tail : 0), 0);
  return sounds.reduce((end, cue) => {
    if (!cue.at.startsWith("@")) return end;
    let predicted = false;
    const start = namedTime(cue.at, id => events.find(e => e.id === id), key => { predicted = forecast?.has(key) ?? false; });
    const label = "sfx " + cue.at;
    return Math.max(end, checked(checked(start, label, predicted) + (cue.length ?? 0), label, predicted));
  }, last);
}

/** Keep local seconds in the receipt, alongside the measured excerpt and its authored edit. */
export function eventReceipt(cues: SceneEvent[], events: PageEvent[]) {
  return events.map(({ levels: _levels, ...event }, index) => {
    const cue = cues[index]!;
    if (cue.file === undefined) return { ...event, kind: "visual" as const };
    return { ...event, kind: cue.speaker ? "voice" as const : "sound" as const,
      clip: { file: cue.file, from: cue.from ?? 0, gain: cue.gain ?? 0, fadeOut: cue.fadeOut ?? 0,
        measuredDuration: Number((event.end - event.start).toFixed(9)) } };
  });
}
