import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CompiledCinematicScene } from "./cinematic-compiler.js";
import type { PitchScene } from "./source.js";

const RATE = 24000;

function wav(samples: Float32Array): Buffer {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, index) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + index * 2));
  return data;
}

function tone(frequency: number, time: number): number {
  return Math.sin(2 * Math.PI * frequency * time);
}

function music(policy: CompiledCinematicScene["sound"]["music"]): Float32Array {
  const bpm = policy === "drive" ? 128 : policy === "pulse" ? 84 : policy === "groove" ? 96 : 60;
  const root = policy === "drive" ? 110 : policy === "pulse" ? 98 : policy === "groove" ? 130.81 : 87.31;
  const beat = 60 / bpm;
  const samples = new Float32Array(Math.ceil(beat * 8 * RATE));
  for (let index = 0; index < samples.length; index++) {
    const t = index / RATE;
    const phase = t % beat;
    const attack = Math.min(1, t / 0.15);
    const kick = Math.exp(-phase * (policy === "drive" ? 18 : 11));
    const pulse = tone(root * (1 - Math.min(0.35, phase * 0.5)), t) * kick;
    const pad = (tone(root * 2, t) + tone(root * 2.5, t) + tone(root * 3, t)) / 3;
    const arp = policy === "drive"
      ? tone(root * 4 * [1, 1.25, 1.5, 2][Math.floor(t / (beat / 2)) % 4]!, t) * Math.exp(-(t % (beat / 2)) * 10)
      : policy === "groove" ? tone(root * 4, t) * Math.exp(-phase * 5) : 0;
    const noise = policy === "room" ? 0 : (Math.sin(index * 12.9898) * 43758.5453) % 1 * Math.exp(-phase * 35) * 0.08;
    samples[index] = (pulse * 0.22 + pad * 0.11 + arp * 0.07 + noise) * attack;
  }
  return samples;
}

function accent(role: CompiledCinematicScene["sound"]["accent"]): Float32Array {
  const seconds = role === "impact" ? 0.65 : role === "page" ? 0.3 : 0.22;
  const samples = new Float32Array(Math.ceil(seconds * RATE));
  for (let index = 0; index < samples.length; index++) {
    const t = index / RATE;
    const envelope = Math.exp(-t * (role === "impact" ? 7 : 20));
    const body = role === "impact" ? tone(90 - t * 70, t) * 0.65
      : role === "hit" ? (tone(170, t) + tone(263, t) * 0.4) * 0.5
        : role === "key" ? tone(1200, t) * 0.3 : (Math.sin(index * 31.17) * 0.15 + tone(420 + t * 400, t) * 0.1);
    samples[index] = body * envelope * Math.min(1, t * 500);
  }
  return samples;
}

function cached(root: string, value: unknown, samples: () => Float32Array): string {
  const name = `${createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 20)}.wav`;
  const relative = `.agentic-screencast/cinematic-sound/${name}`;
  const file = resolve(root, relative);
  if (!existsSync(file)) {
    mkdirSync(resolve(root, ".agentic-screencast", "cinematic-sound"), { recursive: true });
    const next = `${file}.partial-${process.pid}`;
    writeFileSync(next, wav(samples()));
    renameSync(next, file);
  }
  return relative;
}

export function materializeCinematicSound(scenes: CompiledCinematicScene[], root: string): Array<Pick<PitchScene, "music" | "sfx">> {
  return scenes.map(({ sound }, index) => {
    const cues: Pick<PitchScene, "music" | "sfx"> = {};
    if (sound.on !== "none" && sound.accent) {
      cues.sfx = [{
        at: sound.anchor, file: cached(root, { role: sound.accent }, () => accent(sound.accent)),
        gain: sound.accent === "key" ? -12 : -6, duck: sound.duck,
      }];
    }
    if (sound.music) {
      const file = cached(root, { policy: sound.music, version: 2 }, () => music(sound.music));
      cues.music = { at: "0s", file, level: sound.level, duck: sound.duck, fadeOut: 1.6 };
    } else if (scenes[index - 1]?.sound.music) {
      cues.music = { at: "0s", stop: true };
    }
    return cues;
  });
}
