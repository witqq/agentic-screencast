import { SpeechKitResponseError } from "./speechkit-request.js";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";

interface Permission { authorized: boolean; retry?: string }

export function voiceJobs(engine:string|undefined,retry?:string) {
  if(engine!=="openai")return 1;
  const raw=process.env.AGENTIC_SCREENCAST_VOICE_JOBS??"1";
  if(!/^[1-4]$/.test(raw))throw new Error("AGENTIC_SCREENCAST_VOICE_JOBS must be 1..4");
  return retry?1:Number(raw);
}

function receipt(marker:string) {
  let pending:{token:string;pid?:number};
  const invalid=()=>new Error("Unreadable voice request receipt. Check the local cache.");
  try {pending=JSON.parse(readFileSync(marker,"utf8"));}
  catch {throw invalid();}
  if(typeof pending?.token!=="string"||!/^[a-f0-9-]{36}$/.test(pending.token))throw invalid();
  if(pending.pid!==undefined){
    if(!Number.isSafeInteger(pending.pid)||pending.pid<=0)throw invalid();
    try {process.kill(pending.pid,0);throw new Error("Voice request in progress. Wait for the active build.");}
    catch(e){if((e as NodeJS.ErrnoException).code!=="ESRCH")throw e;}
  }
  return pending.token;
}

/** Claim a cache miss before a billable request. Only the matching failed
 * attempt can be retried. A crash leaves a recoverable, content-free marker. */
export async function synthesizeOnce(wav:string, permission:Permission, commit:()=>Promise<void>) {
  if (!permission.authorized) throw new Error("Network voice requires spending permission. After approval use --allow-paid or choose a local voice.");
  const marker = wav + ".pending";
  const token = randomUUID();
  if(!permission.retry) {
    try {writeFileSync(marker, JSON.stringify({ token, pid:process.pid }), {flag:"wx",mode:0o600});}
    catch(error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      throw uncertain(receipt(marker));
    }
  } else {
    const pending=receipt(marker);
    if(pending!==permission.retry)throw uncertain(pending);
    // Serialize competing consumers of the same retry token.
    const used = wav + "." + pending + ".claimed";
    writeFileSync(used,"",{flag:"wx",mode:0o600});
    try {
      if (receipt(marker)!==pending) throw new Error("Voice retry already consumed.");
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

interface Request<T> {wav:string;at:string;record:()=>Promise<T>}

/** The batch contains one entry per prepared phrase. Inspect the entire
 * selection before starting work. synthesizeOnce still owns the atomic claim. */
export async function voiceBatch<T>(requests:Map<string,Request<T>>,width:number,retry?:string) {
  const work=[...requests];
  const missing=work.filter(([,r])=>!existsSync(r.wav));
  const pending=missing.flatMap(([line,r])=>{
    if(!existsSync(r.wav+".pending"))return [];
    try {return [{line,at:r.at,token:receipt(r.wav+".pending")}];}
    catch(error){throw new Error(r.at+": "+(error as Error).message);}
  });
  const selected=retry?pending.find(p=>p.token===retry):undefined;
  const unresolved=pending.filter(p=>p!==selected);
  const explain=()=>unresolved.map(p=>p.at+": "+uncertain(p.token).message).join(" | ");
  if(retry&&!selected)throw new Error("No matching pending voice request for --retry. Check the selected film. "+explain());
  if(!retry&&pending.length)throw new Error(explain());
  const results=new Map<string,T>();
  const errors:string[]=[];
  let cursor=0;
  async function worker() {
    while(!errors.length&&cursor<work.length) {
      const [line,request]=work[cursor++]!;
      if(selected&&line!==selected.line&&!existsSync(request.wav))continue;
      try {results.set(line,await request.record());}
      catch(error){errors.push(request.at+": "+(error as Error).message);}
    }
  }
  await Promise.all(Array.from({length:Math.min(width,work.length)},worker));
  if(errors.length)throw new Error(errors.join(" | "));
  if(selected&&results.size!==work.length)
    throw new Error("Retry saved. Other recordings are still missing. "+(explain()||"Review remaining charges and resume without --retry."));
  return results;
}
