import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { FFMPEG } from "./voice/audio.js";

export type Span = { start: number; end: number };
export type Signal = Span & { kind: "quiet" | "still" | "black" | "change" };
export type Level = { at: number; momentaryLUFS: number };

type Change = { at: number; fraction: number; x: number; y: number };
const rate = 4;

/** The centroid describes changed pixels, never the identity of a subject or the viewer's gaze. */
async function pictureChanges(stream: AsyncIterable<Buffer>, scenes: Span[]) {
  const size = 96 * 54;
  const changes: (Change | undefined)[] = scenes.map(() => undefined);
  let frame = 0, index = 0;
  let previous: Buffer | undefined;
  let pending = Buffer.alloc(0);
  for await (const chunk of stream) {
    const data = Buffer.concat([pending, chunk]);
    let offset = 0;
    for (; offset + size <= data.length; offset += size) {
      const current = data.subarray(offset, offset + size);
      const at = frame++ / rate;
      while (index < scenes.length && scenes[index].end <= at) index++;
      if (previous && index < scenes.length && at - 1 / rate >= scenes[index].start) {
        let count = 0, x = 0, y = 0;
        for (let p = 0; p < size; p++) {
          if (Math.abs(current[p] - previous[p]) < 16) continue;
          count++;
          x += p % 96 + 0.5;
          y += Math.floor(p / 96) + 0.5;
        }
        const fraction = count / size;
        // A dissolve contributes the same decoded pair to every shot containing both samples.
        for (let i = index; i < scenes.length && scenes[i].start <= at - 1 / rate; i++) {
          if (fraction > (changes[i]?.fraction ?? 0.005))
            changes[i] = { at, fraction, x: x / count / 96, y: y / count / 54 };
        }
      }
      previous = current;
    }
    pending = data.subarray(offset);
  }
  if (pending.length) throw new Error("Incomplete picture sample.");
  return changes;
}

/** Decode locally. Retain event intervals and shot summaries, never a sequence of frames. */
export async function exportSignals(file: string, scenes: Span[], audio: boolean) {
  const end = scenes.at(-1)!.end;
  const events: Signal[] = [];
  const levels: (Level | undefined)[] = scenes.map(() => undefined);
  const open = new Map<"still" | "quiet", number>();
  const finish = (kind: "still" | "quiet", at: number) => {
    const start = open.get(kind);
    if (start !== undefined && at > start) events.push({ kind, start, end: Math.min(end, at) });
    open.delete(kind);
  };
  const ff = spawn(FFMPEG, ["-nostdin", "-nostats", "-hide_banner", "-xerror", "-i", file,
    "-map", "0:v:0", "-vf", "scale=96:54:flags=area,freezedetect=n=0.003:d=0.65,scdet=threshold=8,blackdetect=d=0.2,fps=" + rate + ",format=gray",
    "-threads", "1", "-f", "rawvideo", "pipe:1",
    ...(audio ? ["-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.25,ebur128=peak=none", "-f", "null", "-"] : [])],
  { stdio: ["ignore", "pipe", "pipe"] });
  const result = once(ff, "close");
  let scene = 0;
  let diagnostic = "";
  const read = async () => {
    for await (const line of createInterface({ input: ff.stderr, crlfDelay: Infinity })) {
      diagnostic = (diagnostic + "\n" + line).slice(-600);
      const event = /^\[(?:Parsed_)?(?:freezedetect|silencedetect|blackdetect|scdet|ebur128)(?:_\d+)? @ [^\]]+\] (.+)/u.exec(line)?.[1];
      if (!event) continue;
      const level = /^t:\s*([\d.]+)\s+.*?\bM:\s*(-?[\d.]+)/u.exec(event);
      if (level) {
        const at = Number(level[1]);
        while (scene < scenes.length && scenes[scene].end < at) scene++;
        // Momentary loudness uses a trailing 400 ms window. Ignore partial windows at joins.
        for (let i = scene; i < scenes.length && scenes[i].start <= at; i++) {
          const value = Number(level[2]);
          if (at + 0.001 >= scenes[i].start + 0.4 && value > (levels[i]?.momentaryLUFS ?? -120))
            levels[i] = { at, momentaryLUFS: value };
        }
        continue;
      }
      const edge = /(?:^|\.)(silence|freeze)_(start|end): (-?[\d.]+)/u.exec(event);
      if (edge) {
        const kind = edge[1] === "freeze" ? "still" : "quiet";
        const at = Math.max(0, Number(edge[3]));
        if (edge[2] === "start") open.set(kind, at);
        else finish(kind, at);
      }
      const black = /^black_start:([\d.]+) black_end:([\d.]+)/u.exec(event);
      if (black) events.push({ kind: "black", start: Number(black[1]), end: Number(black[2]) });
      const change = /lavfi\.scd\.time: ([\d.]+)/u.exec(event);
      if (change) events.push({ kind: "change", start: Number(change[1]), end: Number(change[1]) });
    }
  };
  const [[code], changes] = await Promise.all([result, pictureChanges(ff.stdout, scenes), read()]);
  if (code !== 0) throw new Error("Export decode failed. " + diagnostic.trim());
  finish("quiet", end);
  finish("still", end);
  return { levels, changes, events: events.sort((a, b) => a.start - b.start) };
}
