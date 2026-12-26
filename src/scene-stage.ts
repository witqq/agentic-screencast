import { DEFAULTS, type RenderOpts, type RenderScene } from "./render.js";
import { reframedPageOptions } from "./frame-composition.js";
import { layerSafe } from "./part-label.js";
import { resolveTheme } from "./theme.js";
import { assetsForCheck } from "./stage-assets.js";
import { overlayEnd } from "./overlay.js";
import { overlapFrames } from "./assemble.js";
import { nextMusicBeat, type Music } from "./mix.js";
import type { Transition } from "./transition.js";
import { resolveEvents, type SceneEvent } from "./events.js";
import type { PageEvent } from "./page.js";
import { estimatedSpeech, timedOverlay } from "./scene-timing.js";
import { anchorSeconds } from "./spotlight.js";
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
  eventCues?: SceneEvent[];
  contentDuration?: number;
  sfx?: Pitch["scenes"][number]["sfx"];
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
  timeline: { duration: number; starts: number[]; ends?: number[]; spoken: number; events?: PageEvent[] },
  presentation: {
    emoji?: Record<string, string>;
    __stickers?: Array<{ src?: string; frames?: string[] }>;
    captionPos?: Exclude<Captions["position"], "auto">;
  } = {},
): RenderScene {
  const captions = scene.captions ?? film.captions;
  const { starts, spoken, duration } = timeline;
  const events = timeline.events ?? resolveEvents(scene, {
    starts, ends: timeline.ends ?? starts.map((_, i) => starts[i + 1] ?? spoken),
  }, directory);
  return {
    page: scene.page, starts, spoken, duration, ...presentation, __src: directory,
    ...(events.length ? { events, contentDuration:scene.contentDuration } : {}),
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

export function sceneDuration(scene: Pick<StageMaterial, "duration" | "cinematic" | "overlay" | "sfx" | "contentDuration">,
  spoken: number, tail: number,
) {
  if (scene.cinematic !== undefined && scene.duration !== undefined) return scene.duration;
  const base = scene.contentDuration;
  let seconds = Math.max(base ?? 0, scene.duration ?? 0, spoken + tail, scene.overlay ? overlayEnd(scene.overlay) + 0.25 : 0);
  // A 100% accent starts at the last content boundary. Its recording
  // must fit, without moving that boundary or the other cues on it.
  if (base !== undefined) for (const cue of scene.sfx ?? []) {
    if (cue.at.endsWith("%")) seconds = Math.max(seconds, anchorSeconds(cue.at, [], base) + (cue.length ?? 0));
  }
  return seconds;
}

/** The middle of the transition precedes the downbeat by two frames. */
export function snapFrames(frames: number, fps: number, clock: number, into?: Transition, music?: Music) {
  if (!into?.snap || !music?.bpm) return frames;
  const middle = clock + frames / fps - overlapFrames(into, fps) / fps / 2;
  const lead = 2 / fps;
  const beat = nextMusicBeat(middle + lead, music.bpm, music.offset ?? 0);
  return frames + Math.round((beat - lead - middle) * fps);
}

export function approximateScene(scene: StageMaterial, film: StageFilm, directory: string,
  options: { codeStyle?: boolean; inspectTiming?:boolean } = {},
) {
  const timing = estimatedSpeech(scene.beats, scene.speechAt, film.previewCps);
  const events = resolveEvents(scene, timing, directory);
  const tail = scene.tail ?? film.tail ?? 0.4;
  const { overlay, contentDuration } = timedOverlay(scene, timing, 0, options.inspectTiming === false ? scene.beats : undefined,
    { events, tail, fps:film.frame?.fps ?? DEFAULTS.fps });
  const prepared = { ...scene, overlay, contentDuration, duration: scene.duration ?? (scene.beats.length ? 0 : 6) };
  const duration = sceneDuration(prepared, timing.spoken, tail);
  const position = scene.captionsAt ?? scene.captions?.position ?? film.captions?.position;
  const stage = stageScene(prepared, film, directory, { ...timing, duration, events }, {
    ...assetsForCheck(prepared, directory, film, "inspect"),
    ...(position && position !== "auto" ? { captionPos: position } : {}),
  });
  return { ...scene, ...stage, ...timing, overlay, codeStyle: options.codeStyle ? 1 : undefined };
}
