import { createHash } from "node:crypto";
import { GENRE_DIRECTIONS, type CinematicGenre } from "./genre.js";
import { CAMERA_MIN_DURATION } from "./overlay.js";
import { resolveMark } from "./marks.js";
import { estimateBeats } from "./spotlight.js";
import type { Captions } from "./source.js";
import type { Zone } from "./format.js";
import type { Look } from "./look.js";

export const CINEMATIC_KINDS = ["reveal", "transformation", "assembly", "proof", "mechanism", "contrast"] as const;
export const CINEMATIC_DIRECTIONS = ["product-cinema", "kinetic-poster", "warm-terminal", "editorial", "technical", "pitch", "vertical-burst"] as const;
export const CINEMATIC_EVENTS = ["intro", "action", "result", "outro"] as const;
export const CINEMATIC_MOTIONS = ["kinetic", "highlight", "inspect", "still"] as const;
export const CINEMATIC_SEAMS = ["cut", "continuity", "reveal", "scale", "surge", "dissolve"] as const;
export const CINEMATIC_MUSIC = ["pulse", "drive", "groove", "room"] as const;
export const CINEMATIC_ACCENTS = ["impact", "hit", "key", "page"] as const;

export interface CinematicSoundPolicy {
  accent: typeof CINEMATIC_ACCENTS[number] | false;
  music: typeof CINEMATIC_MUSIC[number] | false;
  duck: number;
  level: number;
}

interface Staging {
  effects?: boolean;
  sound?: false | Partial<CinematicSoundPolicy>;
  look?: string | (Look & { preset?: string });
}

export const isCinematicClip = (source: string): boolean => /\.(?:webm|mp4|mov|mkv)$/i.test(source);

export type CinematicKind = typeof CINEMATIC_KINDS[number];
export type CinematicDirection = typeof CINEMATIC_DIRECTIONS[number];
export type CinematicEventName = typeof CINEMATIC_EVENTS[number];
export type CinematicMotion = typeof CINEMATIC_MOTIONS[number];
export type CinematicSeamPreset = typeof CINEMATIC_SEAMS[number];

export interface CinematicBeat {
  text: string;
  speech?: string;
  moment?: string;
  /** Source time of this beat in the take, independent of the visible target. */
  mark?: string;
  target?: string;
  motion?: CinematicMotion;
}

export interface CinematicEvent {
  name: CinematicEventName;
  target: string;
  motion?: CinematicMotion;
}

export interface CinematicMaterial {
  source: string;
  marks?: Record<string, number>;
  targets?: Record<string, { area: [number, number, number, number] }>;
}

export interface CinematicScene extends Staging {
  id: string;
  kind: CinematicKind;
  direction?: CinematicDirection;
  seam?: CinematicSeamPreset;
  material: CinematicMaterial;
  beats: CinematicBeat[];
  duration?: number;
  freezeAt?: string | number;
  captions?: Omit<Captions, "srt">;
  climax?: boolean;
}

export interface CinematicVoice extends Record<string, unknown> {
  engine: string;
  name?: string;
  cps?: number;
}

export interface CinematicFilm extends Staging {
  genre?: CinematicGenre;
  direction?: CinematicDirection;
  voice?: CinematicVoice;
  audio?: boolean;
  zone?: Zone;
  captions?: Captions;
  lang?: string;
  pronounce?: unknown;
  frame?: { width: number; height: number; fps: number; scale?: number };
  scenes: CinematicScene[];
}

export interface SpeechTiming {
  duration: number;
}

export function cinematicMeasuredTiming(beats: readonly { scene: string; measuredDuration: number }[]): Record<string, SpeechTiming[]> {
  const timings: Record<string, SpeechTiming[]> = Object.create(null);
  for (const beat of beats) (timings[beat.scene] ??= []).push({ duration: beat.measuredDuration });
  return timings;
}

export interface CinematicBeatPlan extends CinematicBeat {
  start: number;
  end: number;
  clipAt: number | null;
}

export interface CinematicEventPlan extends CinematicEvent {
  at: number;
  clipAt: number | null;
}

export interface CinematicScenePlan extends Staging {
  id: string;
  kind: CinematicKind;
  direction: CinematicDirection;
  material: CinematicMaterial;
  start: number;
  duration: number;
  tail: number;
  /** Zero denotes a cut. Absence denotes a film edge, where a fade is permitted. */
  incomingOverlap?: number;
  outgoingOverlap?: number;
  freezeAt?: number;
  captions?: Captions;
  beats: CinematicBeatPlan[];
  events: CinematicEventPlan[];
  key: string;
}

export interface CinematicSeam {
  from: string;
  to: string;
  kind: CinematicSeamPreset | "zoom" | "push";
  direction: CinematicDirection;
  target?: string;
  duration: number;
  overlap: number;
  key: string;
}

export interface CinematicTimeline {
  scenes: CinematicScenePlan[];
  seams: CinematicSeam[];
}

export function cinematicEvent(plan: CinematicScenePlan, name: CinematicEventName): CinematicEventPlan | undefined {
  const found = plan.events.find(candidate => candidate.name === name);
  if (found || name === "intro" || name === "outro") return found;
  return plan.events.find(candidate => candidate.name === (name === "action" ? "result" : "action"))
    ?? plan.events.find(candidate => candidate.name === "intro");
}

interface DirectionPolicy {
  tail: number;
  seam: Omit<CinematicSeam, "from" | "to" | "key" | "direction" | "target">;
}

const POLICIES: Record<CinematicDirection, DirectionPolicy> = {
  "product-cinema": { tail: 0.4, seam: { kind: "zoom", duration: 0.6, overlap: 0.6 } },
  "kinetic-poster": { tail: 0.2, seam: { kind: "cut", duration: 0, overlap: 0 } },
  "warm-terminal": { tail: 0.6, seam: { kind: "push", duration: 0.5, overlap: 0.5 } },
  editorial: { tail: 0.8, seam: { kind: "dissolve", duration: 0.8, overlap: 0.8 } },
  technical: { tail: 0.6, seam: { kind: "push", duration: 0.5, overlap: 0.5 } },
  pitch: { tail: 0.5, seam: { kind: "scale", duration: 0.65, overlap: 0.65 } },
  "vertical-burst": { tail: 0.25, seam: { kind: "surge", duration: 0.45, overlap: 0.45 } },
};

const SEAM_POLICIES: Record<CinematicSeamPreset, { duration: number; overlap: number }> = {
  cut: { duration: 0, overlap: 0 },
  continuity: { duration: 0.65, overlap: 0.65 },
  reveal: { duration: 0.8, overlap: 0.8 },
  scale: { duration: 0.65, overlap: 0.65 },
  surge: { duration: 0.45, overlap: 0.45 },
  dissolve: { duration: 0.8, overlap: 0.8 },
};

const PLAN_VERSION = 5;

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function hash(value: unknown): string {
  return createHash("sha256").update(stable(value)).digest("hex").slice(0, 16);
}

function requireTiming(scene: CinematicScene, timings: SpeechTiming[] | undefined, cps: number): SpeechTiming[] {
  if (timings && timings.length !== scene.beats.length) {
    throw new Error(`scene ${scene.id}: ${timings.length} speech timings for ${scene.beats.length} beats`);
  }
  if (timings) return timings;
  const { starts, ends } = estimateBeats(scene.beats, 0, cps);
  return ends.map((end, index) => ({ duration: end - starts[index]! }));
}

export function cinematicDirection(film: CinematicFilm, scene: CinematicScene): CinematicDirection {
  return directionChoice(film, scene).direction;
}

export function directionChoice(film: CinematicFilm, scene: CinematicScene) {
  if (scene.direction) return { direction: scene.direction, directionFrom: "scene" };
  if (film.direction) return { direction: film.direction, directionFrom: "film" };
  const genre = film.genre ?? "product-demo";
  return { direction: GENRE_DIRECTIONS[genre], directionFrom: film.genre ? "genre" : "default", genre };
}

function sourceSecond(scene: CinematicScene, reference: string | number, field: string): number {
  const where = `scene ${scene.id}: ${field}`;
  const second = typeof reference === "number" ? reference
    : resolveMark(reference, { marks: scene.material.marks ?? {}, trimmed: 0, clicks: [] }, where)?.second;
  if (second === undefined || !Number.isFinite(second) || second < 0) {
    throw new Error(`${where}: expected a non-negative time in the take, got ${reference}`);
  }
  return second;
}

function outgoing(direction: CinematicDirection, effects: boolean, to: CinematicScene) {
  const preset = to.seam ?? (effects ? undefined : "cut");
  return preset ? { kind: preset, ...SEAM_POLICIES[preset] } : POLICIES[direction].seam;
}

/** Only the timing of a join crosses a selection boundary. No adjacent take is required. */
type Boundary = Pick<CinematicSeam, "from" | "to" | "duration" | "overlap">;
type CinematicSelection = CinematicFilm & { boundaries?: Boundary[] };

export function selectCinematicScenes(film: CinematicSelection, ids: readonly string[]): CinematicSelection {
  const keep = new Set(ids);
  const scenes = film.scenes.filter(scene => keep.has(scene.id));
  if (scenes.length !== ids.length) throw new Error("Expected distinct scene names from the cinematic film");
  if (scenes.length === film.scenes.length) return film;
  const boundaries = (film.boundaries ?? []).filter(edge => keep.has(edge.from) || keep.has(edge.to));
  for (let i = 1; i < film.scenes.length; i++) {
    const from = film.scenes[i - 1]!, to = film.scenes[i]!;
    if (keep.has(from.id) === keep.has(to.id) || film.boundaries?.some(edge => edge.from === from.id)) continue;
    const { duration, overlap } = outgoing(cinematicDirection(film, from), from.effects ?? film.effects ?? true, to);
    boundaries.push({ from: from.id, to: to.id, duration, overlap });
  }
  return { ...film, scenes, boundaries };
}

function planScene(
  scene: CinematicScene,
  film: CinematicFilm,
  timings: SpeechTiming[] | undefined,
  start: number,
  incomingOverlap: number | undefined,
  exit: Pick<CinematicSeam, "duration" | "overlap"> | undefined,
): CinematicScenePlan {
  const direction = cinematicDirection(film, scene);
  const policy = POLICIES[direction];
  const measured = requireTiming(scene, timings, film.voice?.cps ?? 15);
  const effects = scene.effects ?? film.effects ?? true;
  const sound = film.audio === false || scene.sound === false || (scene.sound === undefined && film.sound === false)
    ? false : { ...film.sound, ...scene.sound };
  const captions = { ...film.captions, ...scene.captions };
  const freezeAt = scene.freezeAt === undefined ? undefined : sourceSecond(scene, scene.freezeAt, "freezeAt");
  // An explicit mark switches the whole take to independently named time and subject.
  const explicit = scene.beats.some(beat => beat.mark !== undefined);
  const clip = isCinematicClip(scene.material.source);
  let previousSecond: number | null = null;
  const events: CinematicEventPlan[] = [];
  let currentTarget: string | undefined;
  let cursor = 0;
  const beats = scene.beats.map((beat, index): CinematicBeatPlan => {
    const where = `scene ${scene.id}: beat ${index}`;
    currentTarget = beat.target ?? currentTarget;
    const area = currentTarget && scene.material.targets?.[currentTarget]?.area;
    const legacy = currentTarget && Object.hasOwn(scene.material.marks ?? {}, currentTarget)
      ? scene.material.marks![currentTarget] : undefined;
    if (clip && beat.target && !area && (explicit || (legacy === undefined && (scene.material.marks || scene.material.targets)))) {
      throw new Error(`${where}: unknown clip target "${beat.target}"`);
    }
    if ((beat.motion === "inspect" || beat.motion === "highlight" || beat.motion === "kinetic")
      && (!currentTarget || (clip && !area))) {
      throw new Error(`${where}: ${beat.motion} requires a visible target${clip ? " with an area" : ""}`);
    }
    const clipAt = beat.mark !== undefined ? sourceSecond(scene, beat.mark, `beat ${index} mark`)
      : clip && !explicit && freezeAt === undefined ? legacy ?? null : null;
    if (clipAt !== null) {
      if (previousSecond !== null && clipAt < previousSecond) throw new Error(`${where}: take marks must follow recording order`);
      previousSecond = clipAt;
    }
    if (currentTarget) {
      const name = index === 0 ? "intro" : index === scene.beats.length - 1 ? "result" : "action";
      events.push({ name, target: currentTarget, at: cursor, clipAt, ...(beat.motion ? { motion: beat.motion } : {}) });
    }
    const current = { ...beat, clipAt, start: cursor, end: cursor + measured[index]!.duration };
    cursor = current.end;
    return current;
  });
  const transition = exit?.duration ?? 0;
  const tail = beats.length ? Math.max(policy.tail, transition > 0 ? transition + 0.15 : 0) : 0;
  // A shorter recording must still leave time for a requested move and hold.
  const inspection = events.findLast(event => event.motion === "inspect");
  const duration = Math.max(cursor + tail, scene.duration ?? 0, inspection ? inspection.at + CAMERA_MIN_DURATION : 0);
  if (beats.length === 1 && events.length) events.push({ ...events[0]!, name: "result" });
  if (currentTarget) {
    events.push({ name: "outro", target: currentTarget, at: duration, clipAt: previousSecond });
  }
  return {
    id: scene.id,
    kind: scene.kind,
    direction,
    material: scene.material,
    start,
    duration,
    tail, freezeAt, effects, sound, captions, incomingOverlap, outgoingOverlap: exit?.overlap,
    beats,
    events,
    key: hash({ plan: PLAN_VERSION, scene, direction, voice: film.voice, speech: measured, effects, sound, captions, tail }),
  };
}

function seamBetween(from: CinematicScenePlan, to: CinematicScene): Omit<CinematicSeam, "key"> {
  const { kind, duration, overlap } = outgoing(from.direction, from.effects !== false, to);
  const previous = cinematicEvent(from, "result")?.target;
  const incoming = to.beats[0]?.target;
  const fromHtml = !isCinematicClip(from.material.source);
  const toHtml = !isCinematicClip(to.material.source);
  const target = kind === "continuity"
    ? fromHtml && toHtml && previous === incoming ? previous : undefined
    : (kind === "reveal" || kind === "scale" || kind === "zoom") && fromHtml ? previous : undefined;
  return {
    from: from.id, to: to.id, kind, direction: from.direction, target,
    duration, overlap,
  };
}

export function cinematicStills(plan: CinematicScenePlan, incoming = plan.incomingOverlap ?? 0, outgoing = plan.outgoingOverlap ?? 0): Array<{ at: string; note: CinematicEventName }> {
  const latest = Math.max(0, plan.duration - Math.max(0.35, outgoing + 0.05));
  const earliest = Math.min(latest, Math.max(1, incoming + 0.4));
  return plan.events.filter(event => event.name !== "outro").map(event => ({
    at: String(Math.max(earliest, Math.min(latest, event.at + (event.name === "result" ? 1.5 : 0.35)))),
    note: event.name,
  }));
}

export function planCinematicFilm(film: CinematicSelection, speech: Record<string, SpeechTiming[]> = {}): CinematicTimeline {
  const scenes: CinematicScenePlan[] = [];
  const seams: CinematicSeam[] = [];
  for (const [index, scene] of film.scenes.entries()) {
    const previous = scenes.at(-1);
    const entry = film.boundaries?.find(edge => edge.to === scene.id);
    const seam = previous && !entry ? seamBetween(previous, scene) : undefined;
    const start = previous ? previous.start + previous.duration - (seam?.overlap ?? 0) : 0;
    const timings = Object.hasOwn(speech, scene.id) ? speech[scene.id] : undefined;
    const next = film.scenes[index + 1];
    const exit = film.boundaries?.find(edge => edge.from === scene.id)
      ?? (next ? outgoing(cinematicDirection(film, scene), scene.effects ?? film.effects ?? true, next) : undefined);
    const current = planScene(scene, film, timings, start, entry?.overlap ?? seam?.overlap, exit);
    scenes.push(current);
    if (previous && seam) seams.push({ ...seam, key: hash({ plan: PLAN_VERSION, from: previous.key, to: current.key, seam }) });
  }
  return { scenes, seams };
}
