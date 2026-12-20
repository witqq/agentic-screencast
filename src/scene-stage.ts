import { DEFAULTS, type RenderOpts, type RenderScene } from "./render.js";
import { reframedPageOptions } from "./frame-composition.js";
import { layerSafe } from "./part-label.js";
import { resolveTheme } from "./theme.js";
import { assetsForCheck } from "./stage-assets.js";
import { overlayEnd } from "./overlay.js";
import { estimatedSpeech, timedOverlay } from "./scene-timing.js";
import type { Device } from "./device.js";
import type { Beat, Captions, Pitch } from "./source.js";

type StageBeat = Pick<Beat, "text" | "moment" | "focus" | "speech"> & {knownDuration?:number};
export type StageFilm = Pick<Pitch, "frame" | "reframe" | "theme" | "safe" | "progress" | "captions" | "emoji" | "dir" | "tail" | "previewCps" | "providers"> & {
  scenes: Parameters<typeof layerSafe>[0]["scenes"];
};
export type StageMaterial = {
  id: string;
  target?: string;
  mustRead?: string;
  kind?:string;
  speechAt?: number;
  duration?: number;
  video?: boolean;
  freezeAt?: number;
  device?: Device;
  overlay?: Pitch["scenes"][number]["overlay"];
  overlayRaw?: Pitch["scenes"][number]["overlayRaw"];
  spotlight?: Pitch["scenes"][number]["spotlight"];
  tail?: number;
  captionsAt?: Pitch["scenes"][number]["captionsAt"];
  captions?: Captions;
  cinematic?: number;
  page: string;
  beats: StageBeat[];
  theme?: unknown;
  provider?: string;
  nativePortrait?: boolean;
};

export function stageFrame(film: Pick<StageFilm, "frame" | "reframe">,
  scene?: Pick<StageMaterial, "provider" | "nativePortrait" | "video" | "freezeAt" | "device">,
  output: RenderOpts = { ...DEFAULTS, ...film.frame },
): RenderOpts {
  const landscapePage = scene?.provider === "page" && !scene.nativePortrait;
  const frozenPage = scene?.video && scene.freezeAt !== undefined && !scene.device;
  return film.reframe && (landscapePage || frozenPage) ? reframedPageOptions(output, film.reframe) : output;
}

/** Project an authored scene and a chosen timeline onto the browser's inputs. */
export function stageScene(
  scene: StageMaterial, film: StageFilm, directory: string,
  timeline: { duration: number; starts: number[]; spoken: number },
  presentation: {
    emoji?: Record<string, string>;
    __stickers?: Array<{ src?: string; frames?: string[] }>;
    captionPos?: Exclude<Captions["position"], "auto">;
  } = {},
): RenderScene {
  const captions = scene.captions ?? film.captions;
  return {
    page: scene.page, ...timeline, ...presentation, __src: directory,
    theme: scene.theme ?? film.theme ?? resolveTheme(undefined),
    safe: layerSafe(film, stageFrame(film)),
    captionStyle: captions?.style,
    captionEverywhere: captions?.everywhere,
    subScale: captions?.size,
    captionLook: captions?.look,
    beats: scene.beats.length,
    beatMoments: scene.beats.map(beat => beat.moment ?? null),
    beatFocus: scene.beats.map(beat => beat.focus ?? null),
    beatTexts: scene.beats.map(beat => beat.text),
  };
}

export function approximateScene(scene: StageMaterial, film: StageFilm, directory: string,
  options: { codeStyle?: boolean; inspectTiming?:boolean } = {},
) {
  const timing = estimatedSpeech(scene.beats, scene.speechAt, film.previewCps);
  const overlay = timedOverlay(scene,timing,0,options.inspectTiming===false?scene.beats:undefined).overlay;
  const duration = scene.cinematic !== undefined && scene.duration !== undefined ? scene.duration
    : Math.max(scene.duration ?? (scene.beats.length ? 0 : 6), timing.spoken + (scene.tail ?? film.tail ?? 0.4),
    overlay ? overlayEnd(overlay) + 0.25 : 0);
  const position = scene.captionsAt ?? scene.captions?.position ?? film.captions?.position;
  const stage = stageScene(scene, film, directory, { ...timing, duration }, {
    ...assetsForCheck({ ...scene, overlay }, directory, film, "inspect"),
    ...(position && position !== "auto" ? { captionPos: position } : {}),
  });
  return { ...scene, ...stage, ...timing, overlay, codeStyle: options.codeStyle ? 1 : undefined };
}
