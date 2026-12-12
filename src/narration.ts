import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const ffmpeg: string = createRequire(import.meta.url)("ffmpeg-static");
const rate = 4000;
export type NarrationMode = "spoken" | "silent";

export function narrationMode(value?: string): NarrationMode | undefined {
  if (value === undefined || value === "spoken" || value === "silent") return value;
  throw new Error("Expected --narration spoken|silent");
}

function samples(file: string, start: number, duration: number): Int16Array {
  const pcm = execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-ss", String(start), "-i", file, "-t", String(duration),
    "-map", "0:a:0", "-ac", "1", "-ar", String(rate), "-f", "s16le", "-"], {maxBuffer: Math.ceil(duration * rate * 2) + 65536});
  return new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
}

export function measureNarration(film: string, wav: string, start: number, duration: number, engine: string) {
  const reference = samples(wav, 0, duration);
  const width = Math.min(rate / 4, reference.length);
  if (!width) throw new Error("Empty narration sample");
  let offset = 0, energy = 0;
  for (let i = 0; i + width <= reference.length; i += Math.max(1,Math.floor(width/2))) {
    let candidate = 0;
    for (let j = 0; j < width; j++) candidate += reference[i+j]! ** 2;
    if (candidate > energy) { energy = candidate; offset = i; }
  }
  const time = start + offset / rate;
  const from = Math.max(0, time - 0.035);
  const mix = samples(film, from, width/rate + 0.07);
  let best = 0, levelDb = -120;
  for (let i = 0; energy && i + width <= mix.length; i++) {
    let cross = 0, total = 0;
    for (let j = 0; j < width; j++) {
      cross += reference[offset+j]! * mix[i+j]!;
      total += mix[i+j]! ** 2;
    }
    const ratio = cross > 0 && total ? cross / Math.sqrt(total * energy) : 0;
    if (ratio > best) {
      best = ratio;
      levelDb = 20 * Math.log10(cross / Math.sqrt(energy * width) / 32768);
    }
  }
  return {engine, at:time, seconds:width/rate, correlation:best, levelDb};
}

type Sample = ReturnType<typeof measureNarration>;
type Receipt = { narration?: string; beats?: {start:number; spoken:number; narration?:Sample}[];
  audit?: {measured?: {audioStreams?:number}} };

export function narrationFindings(report: Receipt, mode: NarrationMode): string[] {
  if (mode !== report.narration) return ["Build with --narration " + mode];
  if (mode === "silent") return report.audit?.measured?.audioStreams === 0 ? [] : ["Expected a silent export without an audio stream"];
  if (report.audit?.measured?.audioStreams !== 1) return ["Expected one audio stream for a spoken export"];
  if (!report.beats?.length) return ["No narration beats"];
  return report.beats.flatMap((beat,i) => {
    const s = beat.narration;
    // 0.80 correlation requires projected speech power to exceed the remaining mix.
    return s && s.engine && s.engine !== "stub" && Number.isFinite(s.levelDb) && s.levelDb >= -40 &&
      Number.isFinite(s.correlation) && s.correlation >= 0.80 && s.correlation <= 1.00001 && s.seconds > 0 &&
      s.at >= beat.start-0.001 && s.at+s.seconds <= beat.start+beat.spoken+0.002 ? [] : ["Unverified narration at beat "+(i+1)];
  });
}
