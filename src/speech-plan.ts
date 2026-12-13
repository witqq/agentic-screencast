import type { Source } from "./source.js";
import type { VoiceData } from "./voice/types.js";
import { msg } from "./msg.js";
import { speechFor } from "./speech.js";

export interface SpeechBeatPlan {
  anchor: string;
  moment?: string;
  text: string;
  speech: string;
  focus?: import("./source.js").BeatFocus;
  preparation: "explicit" | "rules" | "original";
  spokenCharacters: number;
}

/** Read-only preparation: no engine discovery, synthesis, fingerprint or cache writes. */
export function speechPlan(source: Source, override?: VoiceData): {
  scenes: Array<{ id: string; beats: SpeechBeatPlan[] }>;
} {
  const voice = override ?? source.voice;
  const rules = voice?.rules ?? source.pronounce;
  return { scenes: source.scenes.map((scene) => ({
    id: scene.id,
    beats: scene.beats.map((beat, i) => {
      const speech = beat.speech ?? speechFor(rules, beat.text, source.dir);
      return { anchor: `b${i + 1}`, ...(beat.moment ? {moment:beat.moment} : {}), text: beat.text, speech, ...(beat.focus ? { focus: beat.focus } : {}),
        preparation: beat.speech !== undefined ? "explicit" : rules ? "rules" : "original",
        spokenCharacters: speech.length };
    }),
  })) };
}

/** Preserve spoken context even across intervening silent shots. */
export function audienceParagraphs(plan: ReturnType<typeof speechPlan>, around?: string): string[] {
  const { scenes } = plan;
  const paragraphs = scenes.map(scene => scene.beats.map(beat => beat.speech).join(" ").trim());
  if (around === undefined) return paragraphs.filter(Boolean);
  const index = scenes.findIndex(scene => scene.id === around);
  if (index < 0) throw new Error(msg("build.noScene", { id: around }));
  const before = paragraphs.slice(0, index).findLast(Boolean);
  const after = paragraphs.slice(index + 1).find(Boolean);
  return [before, paragraphs[index], after].filter((text): text is string => Boolean(text));
}
