import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { FFMPEG } from "./audio.js";
import { pcmInput } from "./live-audio.js";
import { sameSpeech, words } from "./transcript.js";
import type { SynthResult } from "./types.js";

const rate = 24000;
const bytesPerSecond = rate * 2;
type Warning = NonNullable<SynthResult["warning"]>;
type Phase = "started" | "reminder" | "acknowledged" | "signal" | "ok" | "error" | "write-failed" | Warning;

function privateTraceRoot() {
  const enabled = process.env.AGENTIC_SCREENCAST_VOICE_TRACE;
  if (enabled === undefined || enabled === "0") return;
  if (enabled !== "1" || !process.getuid) throw new Error("OpenAI: Set AGENTIC_SCREENCAST_VOICE_TRACE to 1 on macOS/Linux or 0 to disable.");
  const home = homedir();
  const config = join(home,".config");
  const app = join(config,"agentic-screencast");
  const root = join(app,"voice-traces");
  const unsafe = new Error("OpenAI: Check the private voice-traces directory, ownership and permissions. Use 0700 and no symlinks.");
  try {
    if (!isAbsolute(home)) throw unsafe;
    for (const dir of [home,config,app,root]) {
      if (dir !== home) mkdirSync(dir,{recursive:true,mode:0o700});
      const stat = lstatSync(dir);
      if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o022) ||
        (dir === root && (stat.mode & 0o777) !== 0o700)) throw unsafe;
    }
  } catch { throw unsafe; }
  return root;
}

export function prepareVoiceTrace() { privateTraceRoot(); }

/** Only locally derived counters and the requested/received words enter the
 * opt-in archive. Never serialize credentials, voice settings or server events. */
export class OpenAITake {
  private readonly chunks:Buffer[] = [];
  private readonly startedAt = Date.now();
  private readonly dir?:string;
  readonly traceId?:string;
  private positive = 0;
  private negative = 0;
  private polarity = 0;
  private previousCrossing = -Infinity;
  private crossings = 0;
  bytes = 0;
  peak = 0;
  first = -1;
  last = -1;
  transcript = "";
  partialTranscript = "";
  transcriptDeltas = 0;
  inputFrames = 0;
  reminder = false;
  acknowledged = false;
  started = false;
  completed = false;
  closeReason?:string;
  failure?:string;
  usage?:{inputText:number; cachedText:number; outputText:number; outputAudio:number} | {seconds:number};

  constructor(readonly expected:string, readonly model:string, private threshold:number) {
    const root = privateTraceRoot();
    if (!root) return;
    this.traceId = randomUUID();
    this.dir = join(root,this.traceId);
    try { mkdirSync(this.dir,{mode:0o700}); }
    catch { throw new Error("OpenAI: Cannot create a private voice trace."); }
  }

  get seconds() { return this.bytes / bytesPerSecond; }
  get quietSeconds() { return this.last < 0 ? this.seconds : (this.bytes - this.last - 2) / bytesPerSecond; }
  get warning():Warning|undefined {
    if (!words(this.transcript)) return "voice-transcript-missing";
    if (!sameSpeech(this.expected,this.transcript)) return "voice-transcript-mismatch";
  }
  get pcm() { return Buffer.concat(this.chunks,this.bytes); }
  get signal() {
    if (!this.bytes) return "empty";
    if (this.first < 0) return "silence";
    // Require sustained, alternating signal. Reject DC steps and isolated clicks.
    if (this.last - this.first < bytesPerSecond * .04 || this.positive < 100 || this.negative < 100 || this.crossings < 6)
      return "insufficient";
    return "audible";
  }

  receive(delta:unknown) {
    if (typeof delta !== "string" || !delta.length || delta.length % 4) throw new Error("OpenAI: Invalid audio frame.");
    const chunk = Buffer.from(delta,"base64");
    if (!chunk.length || chunk.length % 2 || chunk.toString("base64") !== delta || this.bytes+chunk.length > 32*1024*1024)
      throw new Error("OpenAI: Invalid audio frame.");
    const first = this.first;
    for (let i=0;i<chunk.length;i+=2) {
      const sample = chunk.readInt16LE(i);
      const level = Math.abs(sample);
      this.peak = Math.max(this.peak,level);
      if (level < this.threshold) continue;
      if (sample > 0) this.positive++;
      else this.negative++;
      const polarity = Math.sign(sample);
      if (this.polarity && this.polarity !== polarity) {
        // Count nearby reversals only. Even repeated DC steps several hundred
        // milliseconds apart must not add up to audible oscillation.
        const at = this.bytes+i;
        if (at - this.previousCrossing <= bytesPerSecond * .02) this.crossings++;
        this.previousCrossing = at;
      }
      this.polarity = polarity;
      if (this.first < 0) this.first = this.bytes+i;
      this.last = this.bytes+i;
    }
    this.bytes += chunk.length;
    this.chunks.push(chunk);
    if (first < 0 && this.first >= 0) this.log("signal");
  }

  get summary() {
    return `chunks=${this.chunks.length} bytes=${this.bytes} peak=${this.peak} transcript=${this.transcriptDeltas} reminder=${Number(this.reminder)}`;
  }

  log(phase:Phase) {
    if (this.traceId) process.stderr.write(`OpenAI trace ${this.traceId} phase=${phase} ${this.summary}\n`);
  }

  save(reason:string, failed:boolean) {
    if (!this.dir) return;
    try {
      const options = {mode:0o600,flag:"wx"};
      writeFileSync(join(this.dir,"trace.json"),JSON.stringify({
        model:this.model, expected:this.expected, transcript:this.transcript || this.partialTranscript,
        partialTranscript:!!this.partialTranscript,
        transcriptDeltas:this.transcriptDeltas, transcriptStatus:this.warning ?? "matched",
        reason, outcome:failed ? "error" : this.warning ? "warning" : "ok",
        started:this.started, completed:this.completed, closeReason:this.closeReason, failure:this.failure,
        inputFrames:this.inputFrames, chunks:this.chunks.length, bytes:this.bytes, seconds:this.seconds,
        peak:this.peak, crossings:this.crossings, signal:this.signal, firstSignal:this.first<0?null:this.first/bytesPerSecond,
        reminder:this.reminder, acknowledged:this.acknowledged, usage:this.usage,
        startedAt:new Date(this.startedAt).toISOString(), elapsedMs:Date.now()-this.startedAt,
      },null,2)+"\n",options);
      if (this.bytes) {
        const path = join(this.dir,"source.wav");
        writeFileSync(path,"",options);
        execFileSync(FFMPEG,[...pcmInput,"-loglevel","error","-y","-c:a","copy","-f","wav",path],
          {input:this.pcm,stdio:["pipe","ignore","pipe"]});
      }
      this.log(failed ? "error" : this.warning ?? "ok");
    } catch {
      // A failed diagnostic write must never invalidate paid speech or mask a provider failure.
      this.log("write-failed");
    }
  }
}
