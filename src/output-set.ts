import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { fingerprint, intact } from "./delivery.js";

const sha = (s:string) => createHash("sha256").update(s).digest("hex");

/** Stage all outputs together. Publish the verified receipt last and restore
 * the previous set if a rename fails. Never clean a directory supplied by the author. */
export async function stageOutput(requested:string, inputs:string[], only?:string) {
  const dir = realpathSync(dirname(resolve(requested)));
  const film = basename(requested);
  const stem = film.replace(/\.mp4$/i,"");
  const receipt = stem+".report.json";
  const names = [film,stem+".srt",stem+".chapters.vtt",stem+".stills",receipt];
  const dest = (name:string) => join(dir,name);
  const originals = new Set(inputs.map(f => existsSync(f) ? realpathSync(f) : resolve(f)));
  for (const name of names) {
    const target = dest(name);
    if (originals.has(target) || [...originals].some(p=>p.startsWith(target+"/")))
      throw new Error("Output would overwrite a source. Choose a different --out: "+target);
  }
  const before = new Map<string,string|null>();
  for (const name of names) before.set(name,await fingerprint(dest(name)));
  const previous = before.get(receipt) && JSON.parse(readFileSync(dest(receipt),"utf8"));
  if (only && previous && !previous.only) throw new Error("Preview would replace the full export. Use another --out.");
  if (previous && (!intact(previous) || previous.contract !== "scene-beats/1" || !previous.result || !previous.artifacts))
    throw new Error("Choose another --out to keep the existing report.");
  for (const [name,hash] of before) if (name !== receipt && hash && previous?.artifacts?.[name] !== hash)
    throw new Error("Choose another --out to keep existing material: " + dest(name));
  const folder = mkdtempSync(join(dir,".film-"));
  const staged = (name:string) => join(folder,name);
  let keep = false;
  process.once("exit",()=>{if (!keep) rmSync(folder,{recursive:true,force:true});});
  return {
    out:staged(film),
    async publish(data:Record<string,unknown>,result:{film:string;report:string;status:string}) {
      data.out = result.film = dest(film);
      data.report = result.report = dest(receipt);
      data.result = result;
      if (data.srt) data.srt = dest(stem+".srt");
      if (data.chaptersFile) data.chaptersFile = dest(stem+".chapters.vtt");
      for (const row of (data.stills ?? []) as Array<{file:string}>) row.file = join(dest(stem+".stills"),basename(row.file));
      const artifacts:Record<string,string> = {};
      for (const name of names) {
        if (await fingerprint(dest(name)) !== before.get(name)) throw new Error("Output changed during build: "+name);
        if (name !== receipt) {
          const hash = await fingerprint(staged(name));
          if (hash) artifacts[name] = hash;
        }
      }
      data.artifacts = artifacts;
      data.integrity = sha(JSON.stringify(data));
      writeFileSync(staged(receipt),JSON.stringify(data,null,1)+"\n",{mode:0o600});
      const saved:string[] = [], placed:string[] = [];
      keep = true;
      try {
        for (const name of [...names].reverse()) if (before.get(name)) {
          renameSync(dest(name),staged(".previous-"+name)); saved.push(name);
        }
        for (const name of names) if (existsSync(staged(name))) {
          renameSync(staged(name),dest(name)); placed.push(name);
        }
      } catch (error) {
        for (const name of placed.reverse()) renameSync(dest(name),staged(name));
        for (const name of saved.reverse()) renameSync(staged(".previous-"+name),dest(name));
        keep = false;
        throw error;
      }
      keep = false;
    },
  };
}
