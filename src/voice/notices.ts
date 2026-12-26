import { DICTS, msg } from "../msg.js";
import { finding } from "../rules.js";
import type { SynthResult } from "./types.js";

function isTakeWarning(value: unknown): value is NonNullable<SynthResult["warning"]> {
  return value === "voice-transcript-missing" || value === "voice-transcript-mismatch";
}

export function takeWarning(value: unknown, location: string) {
  if (isTakeWarning(value)) return { location, ...finding(value, msg("build." + value)) };
}

export function warningLine({id, location, message, hint}: {id:string; location:string; message:string; hint:string}) {
  return `warning [${id}] ${location} ${message} ${hint}`;
}

// The renderer also writes private details to stderr. Only allow complete,
// recognised lines through the compact build and animatic interfaces.
const trace = /^OpenAI trace [a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12} phase=(?:started|reminder|acknowledged|signal|ok|voice-transcript-missing|voice-transcript-mismatch|error|write-failed) chunks=\d+ bytes=\d+ peak=\d+ transcript=\d+ reminder=[01]$/;
export function visibleVoiceNotice(line: string): boolean {
  if (process.env.AGENTIC_SCREENCAST_VOICE_TRACE === "1" && trace.test(line)) return true;
  const match = /^warning \[([a-z-]+)\] (s\d+\/b\d+) /.exec(line);
  if (!match || !isTakeWarning(match[1])) return false;
  const [, id, location] = match;
  return Object.values(DICTS).some(dict => line === warningLine({
    id, location, message: dict["build." + id], hint: dict["hint." + id],
  }));
}
