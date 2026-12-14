// Порождение из источника: слайды рядом со сценарием и данные сборки.
//
// Вынесено отдельно, потому что этим пользуются двое — сборка роликов
// и сервер интерфейса записи. Второй способ породить слайды разошёлся бы
// с первым молча: пути подложек разрешаются относительно файла сцен,
// и достаточно разойтись в одном каталоге, чтобы сцены собрались
// из пустого места.
import { recordingSize } from "./video-material.js";
import { materializeCinematicSound } from "./cinematic-sound.js";
import { savePitch } from "./pitch-file.js";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { materialFileOf, MissingMaterialError, parseSource, sceneTheme, specOf, toPitch, SLIDES_DIR,
  type Source, type SourceReadOptions, type UnavailableMaterial } from "./source.js";
import { providerFor } from "./provider/index.js";
import { msg } from "./msg.js";
import { layerSafe } from "./part-label.js";

export interface Generated {
  sourceFiles: string[];
  direction?: import("./cinematic.js").CinematicScenePlan[];
  compilerInputs?: Record<string, string[]>;
  src: Source;
  /** файл данных сборки рядом с источником */
  pitchFile: string;
  /** каталог порождённых слайдов рядом с источником */
  slidesDir: string;
  /** порождённые страницы: сцена → файл. Готовые файлы сюда не входят. */
  pages: Record<string, string>;
  /** Scenes whose visual material is not ready yet, only when preparing the recording UI. */
  skipped: UnavailableMaterial[];
}

/**
 * Источник → слайды и данные сборки. Ничего рукописного между ними.
 *
 * Порождённое кладётся РЯДОМ С ИСТОЧНИКОМ, а не во временный каталог:
 * пути подложек разрешаются относительно файла сцен, и из чужого места
 * слайды не нашлись бы. Имена начинаются с точки и помечены как
 * порождаемые — их не правят руками.
 */
export function slideDestination(src:Source) {
  const tag = [src.variant, src.reframe ? src.format : undefined].filter(Boolean).join("-");
  return {tag,generated:tag ? `${SLIDES_DIR}-${tag}` : SLIDES_DIR};
}

export function generate(src: Source, opts: { sound?: boolean; recording?: boolean; onlyScene?: string; exceptScene?: string } = {}): Generated {
  const dir = src.dir;
  // Каждый язык порождает своё: сборки двух языков рядом не затирают слайды друг друга.
  const {generated}=slideDestination(src);
  const slidesDir = resolve(dir, generated);
  const declared = src.providers ?? {};
  const pages: Record<string, string> = Object.create(null);
  const sourceFiles = new Set<string>();
  const compilerInputs: Record<string,string[]> = Object.create(null);
  const skipped: UnavailableMaterial[] = [];
  const ready: Source["scenes"] = [];
  // Поля слайда — от зоны слоя: у края зоны может стоять название части, и низ слайда уходит над ним.
  const zone = layerSafe({ safe: src.safe, progress: src.progress, scenes: src.scenes.map((s) => ({
    chapter: s.fields.part ?? specOf(s, declared).chapterFrom?.map((k) => s.fields[k]).find(Boolean) })) },
  { width: Number(src.frame?.width ?? 1920), height: Number(src.frame?.height ?? 1080) });
  for (const scene of src.scenes) {
    if (opts.onlyScene && scene.id !== opts.onlyScene || opts.exceptScene && scene.id === opts.exceptScene) continue;
    if (opts.recording && scene.recordUnavailable) {
      skipped.push({ id: scene.id, ...scene.recordUnavailable });
      continue;
    }
    const spec = specOf(scene, declared);
    // Готовый файл порождать нечего: сцена уже назвала его полем.
    if (spec.fileField) {
      const material = materialFileOf(src, scene, spec);
      if (opts.recording && !existsSync(resolve(dir, material.file))) {
        skipped.push({ id: scene.id, kind: spec.video ? "video" : "page", file: material.file });
        continue;
      }
      const viewport=src.takes?.get(scene.id)?.viewport;
      if(viewport)recordingSize(resolve(dir,material.file),viewport);
      if (src.cinematicFilm?.scenes.some(d => d.id === scene.id)) sourceFiles.add(resolve(dir,material.file));
      ready.push(scene);
      continue;
    }
    const provider = providerFor(scene.provider, declared);
    if (!provider.page) {
      throw new Error(msg("provider.cannotDraw", { name: scene.provider }));
    }
    try {
      pages[scene.id] = provider.page(scene, slidesDir,
        { recordInputs: files => {
          (compilerInputs[scene.id] ??= []).push(...files);
          files.forEach(file => sourceFiles.add(file));
        }, frame: src.frame, encode: src.encode,
          theme: scene.fields.theme ? sceneTheme(scene.fields.theme, src.theme) : src.theme,
          pronounce: src.pronounce, lang: src.lang, dir: src.dir, ...(zone ? { safe: zone } : {}),
          ...(src.captions?.everywhere && src.captions.style !== "none" ? { captionsOnSlides: true } : {}),
          ...(src.captions?.size ? { captionsSize: src.captions.size } : {}),
          ...((scene.fields.captions ?? src.captions?.position) ? { captionsAt: (scene.fields.captions?.trim() ?? src.captions!.position) as "bottom" | "top" | "middle" | "auto" } : {}),
          ...(src.progress ? { progressAt: src.progress.position ?? "bottom" } : {}) });
      ready.push(scene);
    } catch (error) {
      if (!opts.recording || !(error instanceof MissingMaterialError)) throw error;
      skipped.push({ id: scene.id, kind: error.kind, file: error.file });
    }
  }
  // A preview must not resolve marks or other material of an omitted scene in toPitch.
  // Keep the full source in the result so frames can still name every valid scene ID.
  const prepared = opts.recording || opts.onlyScene || opts.exceptScene ? { ...src, scenes: ready } : src;
  let direction: Generated["direction"];
  const pitch = toPitch(prepared, generated, selection => {
    direction = selection.timeline.scenes;
    if (opts.sound !== false && src.audio !== false) {
      const sounds = materializeCinematicSound(selection.compiled, src.dir);
      selection.scenes.forEach((s,i) => Object.assign(s,sounds[i]));
    }
  });
  if (opts.onlyScene && ready.length === 1) {
    const {incoming,outgoing} = ready[0]!;
    if (incoming || outgoing) pitch.selection = {incoming,outgoing};
  }
  const pitchFile = savePitch(dir, pitch);
  return { direction, compilerInputs, sourceFiles: [...sourceFiles], src: opts.recording ? prepared : src, pitchFile, slidesDir, pages, skipped };
}

/** То же от пути к сценарию. */
export const generateFrom = (sourcePath: string, opts: { onlyScene?: string; exceptScene?: string } = {}): Generated =>
  generate(parseSource(sourcePath, opts), opts);

/** Selected directed preview, for the animatic consumer. */
export function prepareCinematic(source: Source | string, opts: SourceReadOptions & {sceneIds?:string[]; sound?:boolean} = {}): Generated {
  const full = typeof source === "string" ? parseSource(source, opts) : source;
  const src = { ...full, scenes: full.scenes.filter(scene => (!opts.sceneIds || opts.sceneIds.includes(scene.id)) && (!opts.onlyScene || opts.onlyScene === scene.id) && opts.exceptScene !== scene.id &&
    full.cinematicFilm?.scenes.some(d => d.id === scene.id)) };
  return generate(src, {sound:opts.sound});
}
