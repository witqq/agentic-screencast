import { SpeechKitResponseError } from "./speechkit-request.js";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";

interface Permission { authorized: boolean; retry?: string }

/** Claim a cache miss before a billable request. Only the matching failed
 * attempt can be retried. A crash leaves a recoverable, content-free marker. */
export async function synthesizeOnce(wav:string, permission:Permission, commit:()=>Promise<void>) {
  if (!permission.authorized) throw new Error("Network voice requires spending permission. After approval use --allow-paid or choose a local voice.");
  const marker = wav + ".pending";
  const token = randomUUID();
  const claim = () => writeFileSync(marker, JSON.stringify({ token, pid:process.pid }), {flag:"wx",mode:0o600});
  try { claim(); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const pending = JSON.parse(readFileSync(marker,"utf8")) as { token:string; pid?:number };
    if (!/^[a-f0-9-]{36}$/.test(pending.token)) throw new Error("Unreadable voice request receipt. Check the local cache.");
    if (pending.pid) {
      try { process.kill(pending.pid,0); throw new Error("Voice request in progress. Wait for the active build."); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e; }
    }
    if (pending.token !== permission.retry) throw uncertain(pending.token);
    // Serialize competing consumers of the same retry token.
    const used = wav + "." + pending.token + ".claimed";
    writeFileSync(used,"",{flag:"wx",mode:0o600});
    try {
      if (JSON.parse(readFileSync(marker,"utf8")).token !== pending.token) throw new Error("Voice retry already consumed.");
      writeFileSync(marker,JSON.stringify({token,pid:process.pid}),{mode:0o600});
    } finally { unlinkSync(used); }
  }
  try {
    if (!existsSync(wav)) await commit();
  } catch (error) {
    if (error instanceof SpeechKitResponseError && [400,401,403,404,413,415,422,429].includes(error.status)) {
      unlinkSync(marker);
      throw new Error("SpeechKit: HTTP " + error.status + ". Check credentials, request settings and quota.");
    }
    writeFileSync(marker,JSON.stringify({token}),{mode:0o600});
    throw uncertain(token,error);
  }
  unlinkSync(marker);
}

function uncertain(token:string, cause?:unknown) {
  const diagnostic = cause instanceof SpeechKitResponseError ? "SpeechKit: HTTP " + cause.status + ". " : cause instanceof Error && cause.message.startsWith("OpenAI:")
    ? cause.message.split("\n")[0] + " " : "";
  return new Error(diagnostic + "Voice request outcome unknown. Check usage before authorizing a possible second charge. To retry this attempt only add --retry " + token, {cause});
}
