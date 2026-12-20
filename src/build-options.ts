import { validSceneId } from "./scene-id.js";
import { msg } from "./msg.js";
import { FORMATS } from "./format.js";
import type { NarrationMode } from "./narration.js";
import { BUILTIN, executionOf, isBuiltin } from "./voice/builtin.js";
import { requireRecording } from "./voice/recorded.js";
import type { VoiceData } from "./voice/types.js";
import type { Beat } from "./source.js";
import { rulesOf, speak, type SpeechRules } from "./speech.js";

export function readBuildFlag(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf("--" + name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(msg("build.optionValue", { name }));
  return value;
}

/** Never silently drop a restriction on which paid request can be repeated. */
export function readVoiceRetry(args:readonly string[]) {
  if(args.some(flag=>flag.startsWith("--retry")&&flag!=="--retry")||
    args.filter(flag=>flag==="--retry").length>1)
    throw new Error("Specify one --retry token.");
  return readBuildFlag(args,"retry");
}

export function readVoiceOverride(value: string | undefined): VoiceData | undefined {
  if (value === undefined) return undefined;
  let voice: unknown;
  try { voice = JSON.parse(value); } catch { throw new Error(msg("build.voiceObject")); }
  if (!voice || typeof voice !== "object" || Array.isArray(voice)) throw new Error(msg("build.voiceObject"));
  return voice as VoiceData;
}

/** Ignoring an unsupported override could run a paid engine from the scenario. */
export function unsupportedVoiceOption(args: readonly string[], listing = false): string | undefined {
  const flag = args.find(arg => /^--voice(?:=|$)/.test(arg) || (!listing && /^--engine(?:=|$)/.test(arg)));
  return flag && msg("cli.voiceOption", { flag: flag.split("=")[0]! });
}

/** Resolve before generating pages, asking a provider or calling a voice engine. */
export function resolveBuildVoice(
  configured: VoiceData | null | undefined, narration?: NarrationMode, audio?: boolean,
): VoiceData {
  const voice = configured && Object.keys(configured).length
    ? configured : { engine: "stub", name: "nullvoice" };
  if (typeof voice.engine !== "string" || !voice.engine.trim()) throw new Error(msg("build.voiceEngine"));
  const pitch = voice.pitch;
  if (pitch !== undefined && (typeof pitch !== "number" || !Number.isFinite(pitch) ||
    pitch < -12 || pitch > 12 || pitch === 0)) throw new Error(msg("build.voicePitch"));
  if (narration === "spoken" && (voice.engine === "stub" || audio === false)) {
    throw new Error(msg("build.spokenNeedsVoice"));
  }
  if (narration === "silent" && voice.engine !== "stub") {
    throw new Error(msg("build.silentNeedsStub"));
  }
  if (isBuiltin(voice.engine)) {
    const engine=BUILTIN[voice.engine]!;
    if(engine.bind)return engine.bind(voice);
    engine.settings?.(voice);
  }
  return voice;
}

export function describeBuildVoice(voice: VoiceData) {
  const engine = voice.engine!;
  const settings = isBuiltin(engine) ? BUILTIN[engine].settings?.(voice) : undefined;
  return {
    engine,
    ...(settings ?? (typeof voice.name === "string" ? { name: voice.name } : {})),
    ...(typeof voice.pitch === "number" ? { pitch: voice.pitch } : {}),
    execution: executionOf(engine),
  };
}

function hasSpeechText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function selectBuildScenes<T extends { id: string; beats: Array<{ text: string; speech?: string }> }>(
  scenes: readonly T[], only?: string, narration?: NarrationMode,
): readonly T[] {
  if (!Array.isArray(scenes) || !scenes.length) throw new Error(msg("build.noScenes"));
  const invalid = scenes.findIndex(scene => !validSceneId(scene?.id));
  if (invalid >= 0) throw new Error(msg("build.badScene", { index: invalid + 1 }));
  const ids = new Set<string>();
  for (const scene of scenes) {
    if (ids.has(scene.id)) throw new Error(msg("source.duplicateScene", {id:scene.id}));
    ids.add(scene.id);
  }
  const selected = only === undefined ? scenes : scenes.filter(scene => scene.id === only);
  if (only !== undefined && !selected.length) throw new Error(msg("build.noScene", { id: only }));
  for (const scene of selected) {
    if (!Array.isArray(scene.beats) || scene.beats.some((beat: { text?: unknown; speech?: unknown } | null) =>
      !hasSpeechText(beat?.text) || (beat?.speech !== undefined && !hasSpeechText(beat.speech)))) {
      throw new Error(msg("build.badBeats", { id: scene.id }));
    }
  }
  if (narration === "spoken" && !selected.some(scene => scene.beats.length)) {
    throw new Error(msg("build.spokenNeedsBeats"));
  }
  return selected;
}

export function prepareBuildSpeech(
  scenes: readonly { id: string; beats: Beat[] }[], voice: VoiceData, pronounce: unknown, dir: string,
  narration?: NarrationMode,
): Map<Beat, string> {
  const prepared = new Map<Beat, string>();
  let dictionary: SpeechRules | undefined;
  for (const scene of scenes) {
    for (const [index, beat] of scene.beats.entries()) {
      const speech = beat.speech ?? speak(dictionary ??= rulesOf(voice.rules ?? pronounce, dir), beat.text);
      if (narration === "spoken" && !hasSpeechText(speech)) {
        throw new Error(msg("build.emptySpeech", { id: scene.id, beat: index + 1 }));
      }
      if (voice.engine === "recorded") requireRecording(speech, voice);
      if(voice.engine && isBuiltin(voice.engine))BUILTIN[voice.engine]!.validateSpeech?.(speech,voice);
      prepared.set(beat, speech);
    }
  }
  return prepared;
}

export function buildAudioEnabled(narration?: NarrationMode, audio?: boolean): boolean {
  return narration !== "silent" && audio !== false;
}

export function buildLanguage(configured?: string): string | undefined {
  return process.env.AGENTIC_SCREENCAST_FILM_LANG || configured;
}

export function describeBuildFrame(frame: { width?: number; height?: number } | undefined) {
  const width = frame?.width ?? FORMATS.landscape!.width;
  const height = frame?.height ?? FORMATS.landscape!.height;
  return { width, height, format: width === height ? "square" : width < height ? "vertical" : "landscape" };
}
