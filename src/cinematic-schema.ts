import { readFileSync } from "node:fs";
import { CINEMATIC_ACCENTS, CINEMATIC_DIRECTIONS, CINEMATIC_KINDS, CINEMATIC_MOTIONS, CINEMATIC_MUSIC, CINEMATIC_SEAMS, isCinematicClip, type CinematicFilm } from "./cinematic.js";
import { CINEMATIC_GENRES } from "./genre.js";
import { CAPTION_POSITIONS, validateCaptions } from "./caption-options.js";
import { GRADES, LOOKS, parseLook } from "./look.js";
import { ZONES } from "./format.js";
import { isMarkReference, MARK_REFERENCE } from "./marks.js";
import { validSceneId } from "./scene-id.js";

const captions = {
  style: { enum: ["bar", "subtitle", "karaoke", "none"] }, everywhere: { type: "boolean" },
  size: { type: "number", minimum: 0.8, maximum: 1.6 }, look: { enum: ["outline", "plate"] },
  position: { enum: CAPTION_POSITIONS },
};
const filmCaptions = { ...captions, srt: { type: "boolean" } };
const mix = {
  accent: { enum: [...CINEMATIC_ACCENTS, false] }, music: { enum: [...CINEMATIC_MUSIC, false] },
  duck: { type: "number", minimum: 6, maximum: 40 }, level: { type: "number", minimum: -50, maximum: -6 },
};
const staging = {
  effects: { type: "boolean" },
  sound: { anyOf: [{ const: false }, { type: "object", additionalProperties: false, properties: mix }] },
};
const moment = /^[a-z][a-z0-9-]*$/;
const mark = { type: "string", pattern: `^${MARK_REFERENCE}$` };
const name = { type: "string", pattern: "\\S" };
const sceneId = { type: "string", pattern: "^(?!\\.{1,2}$)(?=.*\\S)[^/\\\\\\u0000]+$" };

export function cinematicJsonSchema(): Record<string, unknown> {
  const fraction = { type: "number", minimum: 0, maximum: 1 };
  const look = (film: boolean) => {
    const names = Object.keys(LOOKS).filter(name => film || !LOOKS[name]!.bars);
    return { anyOf: [{ enum: names }, { type: "object", additionalProperties: false, properties: {
      preset: { enum: names }, grade: { enum: GRADES }, grain: fraction, vignette: fraction,
      ...(film ? { bars: { type: "number", minimum: 1.5, maximum: 3 } } : {}),
    } }] };
  };
  const targetArea = { type: "array", items: fraction, minItems: 4, maxItems: 4 };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Agentic Screencast cinematic film",
    type: "object",
    additionalProperties: false,
    required: ["scenes"],
    properties: {
      ...staging,
      audio: { type: "boolean" },
      lang: name, pronounce: { anyOf: [name, { type: "object" }] },
      zone: { enum: ZONES },
      captions: { type: "object", additionalProperties: false, properties: filmCaptions },
      look: look(true),
      genre: { enum: CINEMATIC_GENRES },
      direction: { enum: CINEMATIC_DIRECTIONS },
      voice: {
        type: "object", required: ["engine"],
        properties: {
          engine: name, name,
          cps: { type: "number", exclusiveMinimum: 0 },
        },
      },
      frame: {
        type: "object", additionalProperties: false,
        required: ["width", "height", "fps"],
        properties: {
          width: { type: "integer", exclusiveMinimum: 0 }, height: { type: "integer", exclusiveMinimum: 0 },
          fps: { type: "number", exclusiveMinimum: 0 }, scale: { type: "number", exclusiveMinimum: 0 },
        },
      },
      scenes: {
        type: "array", minItems: 1,
        items: {
          type: "object", additionalProperties: false,
          required: ["id", "kind", "material", "beats"],
          anyOf: [{ required: ["duration"] }, { properties: { beats: { type: "array", minItems: 1 } } }],
          properties: {
            ...staging,
            captions: { type: "object", additionalProperties: false, properties: captions },
            duration: { type: "number", exclusiveMinimum: 0, maximum: 600 },
            freezeAt: { anyOf: [mark, { type: "number", minimum: 0 }] },
            id: sceneId, kind: { enum: CINEMATIC_KINDS }, look: look(false),
            direction: { enum: CINEMATIC_DIRECTIONS }, seam: { enum: CINEMATIC_SEAMS }, climax: { type: "boolean" },
            material: {
              type: "object", additionalProperties: false, required: ["source"],
              properties: {
                source: name,
                marks: { type: "object", additionalProperties: { type: "number", minimum: 0 } },
                targets: {
                  type: "object",
                  additionalProperties: {
                    type: "object", additionalProperties: false, required: ["area"],
                    properties: { area: targetArea },
                  },
                },
              },
            },
            beats: {
              type: "array",
              items: {
                type: "object", additionalProperties: false, required: ["text"],
                properties: {
                  text: name, speech: name, moment: { type: "string", pattern: moment.source },
                  mark, target: name, motion: { enum: CINEMATIC_MOTIONS },
                },
              },
            },
          },
        },
      },
    },
  };
}

function object(value: unknown, where: string, allowed?: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${where}: expected object`);
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (allowed && !allowed.includes(key)) throw new Error(`${where}.${key}: unknown field; allowed: ${allowed.join(", ")}`);
  }
  return record;
}

function required(record: Record<string, unknown>, keys: string[], where: string): void {
  for (const key of keys) if (record[key] === undefined) throw new Error(`${where}.${key}: required`);
}

function text(value: unknown, where: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${where}: expected non-empty string`);
  return value;
}

function number(value: unknown, where: string, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) throw new Error(`${where}: expected number >= ${minimum}`);
  return value;
}

function integer(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new Error(`${where}: expected positive integer`);
  return value;
}

function oneOf(value: unknown, options: readonly string[], where: string): string {
  const found = text(value, where);
  if (!options.includes(found)) throw new Error(`${where}: expected ${options.join(" | ")}`);
  return found;
}

function array(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${where}: expected array`);
  return value;
}

function validateStaging(record: Record<string, unknown>, where: string): void {
  if (record.look !== undefined) {
    const raw = typeof record.look === "string" ? oneOf(record.look, Object.keys(LOOKS), `${where}.look`)
      : JSON.stringify(object(record.look, `${where}.look`));
    const look = parseLook(raw);
    if (look.bars && where !== "film") throw new Error(`${where}.look: letterbox bars belong to film.look`);
  }
  if (record.effects !== undefined && typeof record.effects !== "boolean") throw new Error(`${where}.effects: expected boolean`);
  if (record.captions !== undefined)
    validateCaptions(object(record.captions, `${where}.captions`, Object.keys(where === "film" ? filmCaptions : captions)));
  if (record.sound === undefined || record.sound === false) return;
  const sound = object(record.sound, `${where}.sound`, Object.keys(mix));
  if (sound.accent !== undefined && sound.accent !== false) oneOf(sound.accent, CINEMATIC_ACCENTS, `${where}.sound.accent`);
  if (sound.music !== undefined && sound.music !== false) oneOf(sound.music, CINEMATIC_MUSIC, `${where}.sound.music`);
  for (const key of ["duck", "level"] as const) {
    const { minimum, maximum } = mix[key];
    if (sound[key] !== undefined && number(sound[key], `${where}.sound.${key}`, minimum) > maximum)
      throw new Error(`${where}.sound.${key}: expected number <= ${maximum}`);
  }
}

export function validateArea(value: unknown, where: string): void {
  const area = array(value, where);
  if (area.length !== 4) throw new Error(`${where}: expected four numbers`);
  const [x, y, w, h] = area.map((part, axis) => number(part, `${where}[${axis}]`));
  if (!w || !h || x + w > 1 || y + h > 1) throw new Error(`${where}: expected a non-empty area inside the frame`);
}

function validateMark(value: unknown, where: string): void {
  const token = text(value, where);
  if (!isMarkReference(token) || token !== token.trim())
    throw new Error(`${where}: expected @name from the take`);
}

export function validateCinematicFilm(value: unknown): CinematicFilm {
  const film = object(value, "film", ["genre", "direction", "voice", "frame", "scenes", "zone", "look", "audio",
    "lang", "pronounce", "captions", ...Object.keys(staging)]);
  required(film, ["scenes"], "film");
  validateStaging(film, "film");
  if (film.audio !== undefined && typeof film.audio !== "boolean") throw new Error("film.audio: expected boolean");
  if (film.genre !== undefined) oneOf(film.genre, CINEMATIC_GENRES, "film.genre");
  if (film.zone !== undefined) oneOf(film.zone, ZONES, "film.zone");
  if (film.lang !== undefined) text(film.lang, "film.lang");
  if (film.pronounce !== undefined && typeof film.pronounce !== "string") object(film.pronounce, "film.pronounce");
  if (film.direction !== undefined) oneOf(film.direction, CINEMATIC_DIRECTIONS, "film.direction");
  if (film.voice !== undefined) {
    const voice = object(film.voice, "film.voice");
    text(voice.engine, "film.voice.engine");
    if (voice.name !== undefined) text(voice.name, "film.voice.name");
    if (voice.cps !== undefined) number(voice.cps, "film.voice.cps", Number.MIN_VALUE);
  }
  if (film.frame !== undefined) {
    const frame = object(film.frame, "film.frame", ["width", "height", "fps", "scale"]);
    required(frame, ["width", "height", "fps"], "film.frame");
    for (const key of ["width", "height"] as const) integer(frame[key], `film.frame.${key}`);
    number(frame.fps, "film.frame.fps", Number.MIN_VALUE);
    if (frame.scale !== undefined) number(frame.scale, "film.frame.scale", Number.MIN_VALUE);
  }
  const scenes = array(film.scenes, "film.scenes");
  if (!scenes.length) throw new Error("film.scenes: at least one scene required");
  const ids = new Set<string>();
  scenes.forEach((item, index) => {
    const where = `film.scenes[${index}]`;
    const scene = object(item, where, ["id", "kind", "direction", "seam", "material", "beats", "climax", "duration",
      "freezeAt", "captions", "look", ...Object.keys(staging)]);
    validateStaging(scene, where);
    required(scene, ["id", "kind", "material", "beats"], where);
    const id = text(scene.id, `${where}.id`);
    if (!validSceneId(id)) throw new Error(`${where}.id: expected a scene name without path separators`);
    if (ids.has(id)) throw new Error(`${where}.id: duplicate scene ${id}`);
    ids.add(id);
    oneOf(scene.kind, CINEMATIC_KINDS, `${where}.kind`);
    if (scene.direction !== undefined) oneOf(scene.direction, CINEMATIC_DIRECTIONS, `${where}.direction`);
    if (scene.seam !== undefined) oneOf(scene.seam, CINEMATIC_SEAMS, `${where}.seam`);
    if (scene.climax !== undefined && typeof scene.climax !== "boolean") throw new Error(`${where}.climax: expected boolean`);
    const material = object(scene.material, `${where}.material`, ["source", "marks", "targets"]);
    required(material, ["source"], `${where}.material`);
    const source = text(material.source, `${where}.material.source`);
    if (scene.duration !== undefined && number(scene.duration, `${where}.duration`, Number.MIN_VALUE) > 600)
      throw new Error(`${where}.duration: expected at most 600 seconds`);
    if (scene.freezeAt !== undefined) {
      if (!isCinematicClip(source)) throw new Error(`${where}.freezeAt: requires a video`);
      if (typeof scene.freezeAt === "string") validateMark(scene.freezeAt, `${where}.freezeAt`);
      else number(scene.freezeAt, `${where}.freezeAt`);
    }
    if (material.marks !== undefined) {
      for (const [name, mark] of Object.entries(object(material.marks, `${where}.material.marks`))) number(mark, `${where}.material.marks.${name}`);
    }
    if (material.targets !== undefined) {
      for (const [name, target] of Object.entries(object(material.targets, `${where}.material.targets`))) {
        const region = object(target, `${where}.material.targets.${name}`, ["area"]);
        required(region, ["area"], `${where}.material.targets.${name}`);
        validateArea(region.area, `${where}.material.targets.${name}.area`);
      }
    }
    const beats = array(scene.beats, `${where}.beats`);
    if (!beats.length && scene.duration === undefined) throw new Error(`${where}.duration: required with empty beats`);
    const moments = new Set<string>();
    beats.forEach((item, beatIndex) => {
      const beatWhere = `${where}.beats[${beatIndex}]`;
      const beat = object(item, beatWhere, ["text", "speech", "target", "motion", "moment", "mark"]);
      required(beat, ["text"], beatWhere);
      text(beat.text, `${beatWhere}.text`);
      if (beat.speech !== undefined) text(beat.speech, `${beatWhere}.speech`);
      if (beat.moment !== undefined) {
        const id = text(beat.moment, `${beatWhere}.moment`);
        if (!moment.test(id) || moments.has(id)) throw new Error(`${beatWhere}.moment: expected a unique moment name`);
        moments.add(id);
      }
      if (beat.mark !== undefined) {
        if (!isCinematicClip(source) || scene.freezeAt !== undefined) throw new Error(`${beatWhere}.mark: requires a playing video`);
        validateMark(beat.mark, `${beatWhere}.mark`);
      }
      if (beat.target !== undefined) text(beat.target, `${beatWhere}.target`);
      if (beat.motion !== undefined) oneOf(beat.motion, CINEMATIC_MOTIONS, `${beatWhere}.motion`);
      if (beat.motion === "kinetic" && isCinematicClip(source)) throw new Error(`${beatWhere}.motion: kinetic requires HTML material`);
    });
  });
  return value as CinematicFilm;
}

export function parseCinematicFilm(path: string): CinematicFilm {
  let value: unknown;
  try { value = JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { throw new Error(`${path}: ${(error as Error).message}`); }
  return validateCinematicFilm(value);
}
