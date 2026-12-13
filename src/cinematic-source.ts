import { recordingSize } from "./video-material.js";
import { savePitch } from "./pitch-file.js";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cinematicDirection, cinematicStills, isCinematicClip, planCinematicFilm, selectCinematicScenes, type CinematicFilm, type CinematicScene } from "./cinematic.js";
import { cinematicOverlay, compileCinematicScene, compileCinematicTransition, DIRECTION_PROFILES } from "./cinematic-compiler.js";
import { materializeCinematicSound } from "./cinematic-sound.js";
import { resolveTheme } from "./theme.js";
import { frameOf, parseFormat, safeOf } from "./format.js";
import { namedClipArea, type Fit } from "./fit.js";
import { parseLook } from "./look.js";
import { marksOf } from "./marks.js";
import { msg } from "./msg.js";
import type { Pitch, PitchScene, RawScene, Source, SourceReadOptions } from "./source.js";
import type { Generated } from "./generate.js";
import { parseCinematicFilm, validateArea } from "./cinematic-schema.js";

export const CINEMATIC_SUFFIX = ".cinematic.json";
export const isCinematicSource = (path: string): boolean => path.endsWith(CINEMATIC_SUFFIX);
const fit: Fit = { mode: "cover", x: 0.5, y: 0.5 };

type Options = SourceReadOptions & { sceneIds?: string[]; sound?: boolean };

function selected(id: string, opts: Options): boolean {
  return (!opts.sceneIds || opts.sceneIds.includes(id)) && (!opts.onlyScene || opts.onlyScene === id) && opts.exceptScene !== id;
}

/** Preserve the sidecar snapshot used to resolve time and geometry for the delivery receipt. */
function resolveTakes(src: Source, film: CinematicFilm, opts: Options): void {
  const takes = new Map<string, ReturnType<typeof marksOf>>();
  const sidecars = new Map<string, string>();
  const frame = src.reframe ?? { width: src.frame?.width ?? 1920, height: src.frame?.height ?? 1080 };
  for (const [index, scene] of film.scenes.entries()) {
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

/** Read the story and referenced take metadata without producing pages, pitch or sound. */
export function cinematicSource(file: string, opts: Options = {}): Source {
  const film = parseCinematicFilm(file);
  const first = DIRECTION_PROFILES[cinematicDirection(film, film.scenes[0]!)];
  const native = !film.frame || film.frame.width > film.frame.height ? "landscape"
    : film.frame.width === film.frame.height ? "square" : "vertical";
  const format = parseFormat(opts.format || process.env.AGENTIC_SCREENCAST_FILM_FORMAT || native);
  if (native !== "landscape" && format !== native)
    throw new Error(msg("source.formatReframe", { format, current: native }));
  const reframe = format !== native ? { width: film.frame?.width ?? 1920, height: film.frame?.height ?? 1080 } : undefined;
  const { width: _width, height: _height, ...rest } = film.frame ?? {};
  const frame = frameOf(format, reframe ? rest : film.frame);
  const src: Source = {
    title: "Cinematic film", cinematicFilm: film, dir: dirname(resolve(file)),
    voice: film.voice ?? null, audio: film.audio, pronounce: film.pronounce,
    lang: opts.lang || process.env.AGENTIC_SCREENCAST_FILM_LANG || film.lang,
    frame, format, reframe, zone: film.zone, safe: safeOf(format, frame, "safe", film.zone),
    theme: resolveTheme(first.theme), captions: { everywhere: true, ...first.captions, ...film.captions },
    scenes: film.scenes.map(rawScene),
  };
  if (film.look !== undefined) {
    src.look = parseLook(typeof film.look === "string" ? film.look : JSON.stringify(film.look));
    if (src.look.bars && reframe) {
      delete src.look.bars;
      src.lookNote = msg("source.letterboxReframe", { format });
    }
    if (src.look.bars) {
      const width = frame!.width!, height = frame!.height!;
      if (width <= height * 1.2) throw new Error(msg("source.lookBars", { width, height }));
      const bar = Math.round((height - width / src.look.bars) / 2);
      if (bar > 0) src.safe = { top: bar, bottom: bar, left: 0, right: 0 };
    }
  }
  resolveTakes(src, film, opts);
  return src;
}

function assemblePitch(src: Source) {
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
  const pitch: Pitch = {
    scenes: pitchScenes, cinematicFilm: selectedFilm, dir: src.dir, previewCps: film.voice?.cps ?? 15,
    frame: src.frame, format: src.format, safe: src.safe, reframe: src.reframe, ...(feed ? { feed } : {}),
    theme: pitchScenes[0]?.theme ?? src.theme, captions: src.captions, audio: src.audio,
    look: src.look, lookNote: src.lookNote, pronounce: src.pronounce, lang: src.lang,
  };
  return { pitch, compiled, timeline };
}

export function cinematicPitch(src: Source): Pitch {
  return assemblePitch(src).pitch;
}

/** Generation is the only step that needs writable storage. */
export function prepareCinematic(source: Source | string, opts: Options = {}): Generated {
  const full = typeof source === "string" ? cinematicSource(source, opts) : source;
  const src = { ...full, scenes: full.scenes.filter(scene => selected(scene.id, opts)) };
  // This is the common preparation boundary for slides, build and animatic.
  // Read-only planning still needs just the scenario and its metadata.
  for(const scene of src.scenes) {
    const viewport=src.takes?.get(scene.id)?.viewport;
    if(viewport) recordingSize(resolve(src.dir,scene.fields.file!),viewport);
  }
  const { pitch, compiled, timeline } = assemblePitch(src);
  if (opts.sound !== false && src.audio !== false) {
    const sounds = materializeCinematicSound(compiled, src.dir);
    pitch.scenes.forEach((scene, index) => Object.assign(scene, sounds[index]));
  }
  const pitchFile = savePitch(src.dir, pitch);
  const sourceFiles = [...new Set(pitch.scenes.map(scene => resolve(src.dir, scene.page)))];
  return { src, direction:timeline.scenes, sourceFiles, pitchFile, slidesDir: resolve(src.dir, ".cinematic"), pages: {}, skipped: [] };
}
