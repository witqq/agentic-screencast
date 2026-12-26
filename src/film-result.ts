import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { verifyDeliveryReport } from "./delivery.js";
import { measureFilm, filmReading, type Report } from "./film-review.js";
import { codeStyleFindings, stillFindings } from "./handover.js";
import { isAdvisory, type Finding } from "./rules.js";
import { narrationFindings, type NarrationMode } from "./narration.js";

type Issue = Finding & {scene?:string; location?:string};
type Export = Report & {
  layout?:string[]; only?: string; out:string; duration:number; report:string; outputMd5:string;
  codeStyle:boolean; warnings:Issue[]; narration?:NarrationMode; storySha256:string
};

export function grouped(findings: Issue[]) {
  const groups = new Map<string,{id:string; locations:string[]; message:string; hint:string}>();
  for (const item of findings) {
    const message = item.scene ? item.message.replace("scene " + item.scene + ": ","").replace("сцена " + item.scene + ": ","") : item.message;
    const key = item.id + "\n" + message;
    const row = groups.get(key) ?? {id:item.id, message, hint:item.hint, locations:[] as string[]};
    const where = item.location ?? item.scene ?? "(film)";
    if (!row.locations.includes(where)) row.locations.push(where);
    groups.set(key,row);
  }
  return [...groups.values()];
}

/** Only an authoring preference may be acknowledged. Integrity and safety are never waived. */
const choices = new Set(["no-subtitles","two-text-layers","title-over-interface","still-in-fade","silent-hits"]);
export function feedback(items:Issue[],accept:string[],revision:string) {
  const requests = items.filter(item => !isAdvisory(item));
  const open:Issue[] = [], accepted:string[] = [], exceptions:string[] = [];
  requests.forEach((item,index)=>{
    const token = item.scene + "/" + item.id + "/" + createHash("sha256").update(JSON.stringify([revision,index,item])).digest("hex").slice(0,16);
    if (choices.has(item.id) && item.scene && item.scene !== "(film)") {
      if (accept.includes(token)) { accepted.push(token); return; }
      exceptions.push(token);
    }
    open.push(item);
  });
  return {open,accepted,exceptions,notices:grouped(items.filter(isAdvisory))};
}

export async function finishFilm(path:string, film:string, data:Export, home:string, accept:string[], failures:string[]) {
  const { open, accepted, exceptions, notices } = feedback(data.warnings,accept,data.storySha256 + data.outputMd5);
  const base = { film:resolve(film), report:resolve(data.report), duration:data.duration, outputMd5:data.outputMd5,
    ...(notices.length ? {warnings:notices} : {}), ...(accepted.length ? {accepted} : {}) };
  if (data.audit.issues.length || failures.length) return { ...base,status:"blocked",problems:[...failures,...data.audit.issues] };
  if (data.only) return {...base,status:"draft",reason:"Selected scene only",issues:grouped(open)};
  const proof = await verifyDeliveryReport(path,film,data,true);
  const problems = [
    ...stillFindings(data,film,proof.source),
    ...(data.codeStyle ? codeStyleFindings(data) : []),
    ...(data.narration ? narrationFindings(data,data.narration) : []),
  ];
  if (problems.length) return {...base,status:"blocked",problems};
  const signals = await measureFilm(film,data,proof,home);
  const folder = resolve(home,"readings",createHash("sha256").update(JSON.stringify(data)).digest("hex"));
  await mkdir(folder,{recursive:true});
  const timeline = resolve(folder,"timeline.txt"), audience = resolve(folder,"audience.txt");
  await writeFile(timeline,filmReading(data,proof,signals)+"\n",{mode:0o600});
  await writeFile(audience,filmReading(data,proof,signals,{audience:true})+"\n",{mode:0o600});
  const timed = !data.narration && data.beats.length > 0;
  return { ...base, timeline, audience, status:timed || open.length || data.layout?.length ? "draft" : "ready",
    ...(data.layout?.length ? {layout:data.layout,action:"Check visible content, framing and readable size in these scenes."} : {}),
    ...(timed ? {reason:"Timing only. Use a real voice or choose silent narration."} : {}),
    ...(open.length ? {issues:grouped(open), exceptions} : {}) };
}
