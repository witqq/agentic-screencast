import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cinematicDirection, cinematicStills, isCinematicClip, planCinematicFilm, selectCinematicScenes, type CinematicFilm, type CinematicScene } from "./cinematic.js";
import { cinematicOverlay, compileCinematicScene, compileCinematicTransition, DIRECTION_PROFILES } from "./cinematic-compiler.js";
import { resolveTheme } from "./theme.js";
import { namedClipArea, type Fit } from "./fit.js";
import { parseLook } from "./look.js";
import { marksOf } from "./marks.js";
import { structured } from "./film-markdown.js";
import type { PitchScene, RawScene, Source, SourceReadOptions } from "./source.js";
import { validateCinematicFilm, validateArea } from "./cinematic-schema.js";

const fit: Fit = { mode: "cover", x: 0.5, y: 0.5 };

type Options = SourceReadOptions & { sceneIds?: string[]; sound?: boolean };

function selected(id: string, opts: Options): boolean {
  return (!opts.sceneIds || opts.sceneIds.includes(id)) && (!opts.onlyScene || opts.onlyScene === id) && opts.exceptScene !== id;
}

/** Preserve the sidecar snapshot used to resolve time and geometry for the delivery receipt. */
export function resolveTakes(src: Source, film: CinematicFilm, opts: Options): void {
  const takes = new Map<string, ReturnType<typeof marksOf>>();
  const sidecars = new Map<string, string>();
  const frame = src.reframe ?? { width: src.frame?.width ?? 1920, height: src.frame?.height ?? 1080 };
  for (const scene of film.scenes) {
    const index = src.scenes.findIndex(s => s.id === scene.id);
    const { material } = scene;
    if (!selected(scene.id, opts) || !isCinematicClip(material.source)) continue;
    const path = resolve(src.dir, material.source);
    if (opts.recording && !existsSync(path)) {
      src.scenes[index]!.recordUnavailable = { kind: "video", file: material.source };
      continue;
    }
    if (!takes.has(path)) {
      takes.set(path, marksOf(path, (file, digest) => { sidecars.set(path, file); (src.resolvedInputs ??= []).push({ path: file, digest }); }));
    }
    const take = takes.get(path);
    (src.takes ??= new Map()).set(scene.id,{path:sidecars.get(path)!, marks:take?.marks ?? {}});
    if (!take) {
      if (opts.recording && !material.marks && (typeof scene.freezeAt === "string" || scene.beats.some(beat => beat.mark))) {
        src.scenes[index]!.recordUnavailable = { kind: "marks", file: `${material.source}.marks.json` };
      }
      continue;
    }
    const size = take.size;
    const targets = { ...material.targets };
    for (const { target } of scene.beats) {
      if (!target || Object.hasOwn(targets, target) || !Object.hasOwn(take.rects ?? {}, target)) continue;
      const rect = take.rects![target]!;
      const where = `${path}.marks.json: rects.${target}`;
      const area = namedClipArea(where, rect, size, frame, fit);
      src.takes!.get(scene.id)!.viewport=size;
      validateArea(area, where);
      targets[target] = { area };
    }
    material.marks = { ...take.marks, ...material.marks };
    if (Object.keys(targets).length) material.targets = targets;
  }
}

function rawScene(scene: CinematicScene): RawScene {
  const video = isCinematicClip(scene.material.source);
  const provider = video ? "video" : "page";
  return {
    id: scene.id, provider, kind: provider,
    fields: {
      [video ? "file" : "page"]: scene.material.source,
      ...(scene.duration !== undefined ? { duration: String(scene.duration) } : {}),
      ...(scene.freezeAt !== undefined ? { freezeAt: String(scene.freezeAt) } : {}),
    },
    beats: scene.beats, caption: scene.beats.map(beat => beat.text).join(" "),
  };
}

/** Resolve directed materials in the same scene list as ordinary providers. */
export function bindDirection(src: Source, defaults: Record<string,unknown>): void {
  const directed = src.scenes.filter(s => s.provider === "motion");
  if (!directed.length) {
    if (Object.keys(defaults).length) throw new Error("Direction defaults require a motion scene.");
    return;
  }
  const scenes = directed.map(s => {
    const row: Record<string,unknown> = {};
    for (const [key, value] of Object.entries(s.fields)) {
      if (["id","kind","beats"].includes(key)) throw new Error(s.id + ": " + key + " belongs in the heading or prose");
      row[key] = /^(?:direction|seam)$/.test(key) || value.startsWith("@") ? value
        : structured(value, s.id + "." + key);
    }
    return { ...row, id:s.id, kind:s.kind, beats:s.beats };
  });
  const film = validateCinematicFilm({ ...defaults, scenes, voice:src.voice ?? undefined, audio:src.audio,
    lang:src.lang, pronounce:src.pronounce, captions:src.captions, zone:src.zone,
    ...(src.frame?.width && src.frame.height && src.frame.fps ? {frame:src.frame} : {}) });
  const boundaries = [];
  for (const [index, item] of film.scenes.entries()) {
    const raw = directed[index]!;
    const before = src.scenes[src.scenes.indexOf(raw)-1];
    if (!index || before !== directed[index-1]) {
      if (item.seam && item.seam !== "cut") throw new Error(item.id + ": a motion seam needs an adjacent motion scene");
      if (index && before) {
        const previous = directed[index-1]!;
        boundaries.push({ from:previous.id, to:src.scenes[src.scenes.indexOf(previous)+1]!.id, duration:0, overlap:0 });
        boundaries.push({ from:before.id, to:item.id, duration:0, overlap:0 });
      }
    }
    Object.assign(raw, rawScene(item));
    if (item.seam === "cut") raw.fields.transition = "cut";
  }
  if (boundaries.length) Object.assign(film,{ boundaries });
  src.cinematicFilm = film;
  if (directed.length === src.scenes.length) {
    const first = DIRECTION_PROFILES[cinematicDirection(film, film.scenes[0]!)];
    src.captions = { everywhere:true, ...first.captions, ...src.captions };
  }
  if (!src.format && src.frame?.width && src.frame.height)
    src.format = src.frame.width > src.frame.height ? "landscape" : src.frame.width === src.frame.height ? "square" : "vertical";
}

export function assemblePitch(src: Source) {
  const film = src.cinematicFilm;
  if (!film) throw new Error("Expected a cinematic source");
  const selectedFilm = selectCinematicScenes(film, src.scenes.map(scene => scene.id));
  const timeline = planCinematicFilm(selectedFilm);
  const compiled = timeline.scenes.map(plan => compileCinematicScene(plan, src.frame?.fps ?? 25));
  const feed = src.zone !== "plain" && (src.format === "vertical" || src.format === "square");
  const pitchScenes = compiled.map((scene, index): PitchScene => {
    const raw = src.scenes[index]!;
    const plan = timeline.scenes[index]!;
    const look = selectedFilm.scenes[index]!.look;
    const video = raw.provider === "video";
    const incoming = timeline.seams.find(seam => seam.to === plan.id);
    const noFade = plan.effects === false || feed;
    const fade = {
      ...(noFade || plan.incomingOverlap !== undefined ? { in: 0 } : {}),
      ...(noFade || plan.outgoingOverlap !== undefined ? { out: 0 } : {}),
    };
    const staged = !video && plan.effects !== false && plan.events.length > 0;
    return {
      id: scene.id, provider: raw.provider, kind: raw.kind, page: scene.source,
      ...(video ? { video: true, fit, ...scene.clip, freezeAt: plan.freezeAt } : { offline: true }),
      ...(staged ? { __cinematicMaterial: scene.kind, __cinematicComposition: scene.composition } : {}),
      beats: raw.beats, caption: raw.caption, duration: scene.duration, tail: plan.tail,
      stills: cinematicStills(plan),
      ...(incoming ? { transition: compileCinematicTransition(incoming) } : {}),
      effects: { cursor: { hidden: true }, ...(Object.keys(fade).length ? { fade } : {}) },
      overlay: cinematicOverlay(scene.overlay), theme: resolveTheme(scene.theme),
      captionsAt: scene.captions.position, captions: scene.captions,
      ...(look !== undefined ? { look: parseLook(typeof look === "string" ? look : JSON.stringify(look)) } : {}),
      cinematic: index,
    };
  });
  return { scenes:pitchScenes, film:selectedFilm, compiled, timeline };
}
