import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { recordingPath } from "./voice/recorded.js";
import type { VoiceData } from "./voice/types.js";
import { speechPlan } from "./speech-plan.js";
import { materialFileOf, parseSceneMusic, parseSfx, parseSource, specOf, type Source } from "./source.js";
import { parseTransition } from "./transition.js";

export async function fileDigest(file: string, algorithm = "sha256"): Promise<string> {
  const digest = createHash(algorithm);
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
}

export async function sceneSourceInputs(source: Source, compilerFiles: string[], voice: VoiceData) {
  // Report's compiler lists every input, including entries and partials for directory sources.
  const files = new Set(compilerFiles.map(file => relative(source.dir, file)));
  for (const file of [source.music?.file, source.pip?.file, ...(source.sfx ?? []).map(cue => cue.file)]) if (file) files.add(file);
  for (const [index, scene] of source.scenes.entries()) {
    const spec = specOf(scene, source.providers);
    if (spec.fileField) files.add(materialFileOf(source, scene, spec).file);
    if (scene.provider === "slides") {
      for (const field of ["file", "image", "fill", "after", "data"]) {
        const path = scene.fields[field];
        if (path) files.add(path);
      }
      for (const file of (scene.fields.images ?? "").split(/(?<!\\)\|/u)) if (file.trim()) files.add(file.replace(/\\\|/gu,"|").trim());
    }
    if (index > 0 && scene.fields.transition) {
      const { sound } = parseTransition(scene.fields.transition);
      if (sound) files.add(sound);
    }
    if (scene.fields.music) {
      const file = parseSceneMusic(scene.fields.music,source.dir).file;
      if (file) files.add(file);
    }
    if (scene.fields.sfx) for (const cue of parseSfx(scene.fields.sfx, source.dir, scene.id, /./)) files.add(cue.file);
  }
  const rules = voice.rules ?? source.pronounce;
  if (typeof rules === "string" && !["ru-latin", "ru-abbr"].includes(rules)) files.add(rules);
  if (voice.engine === "recorded") {
    for (const scene of speechPlan(source,voice).scenes) for (const beat of scene.beats) files.add(relative(source.dir,recordingPath(beat.speech,voice)));
  }
  const required = await Promise.all([...files].map(async path => ({path, digest: await fileDigest(resolve(source.dir, path))})));
  return [...required, ...(source.resolvedInputs ?? []).map(input => ({path:relative(source.dir,input.path), digest:input.digest, optional:true}))];
}

export async function verifyDelivery(sourcePath: string, film: string) {
  const root = dirname(resolve(sourcePath));
  const report = JSON.parse(await readFile(film.replace(/\.[^./]+$/, "") + ".report.json", "utf8"));
  if (report.contract !== "scene-beats/1" || report.only || !Array.isArray(report.sourceInputs)) throw new Error("Current full build receipt required.");
  if (report.storySha256 !== await fileDigest(sourcePath) || report.outputMd5 !== await fileDigest(film, "md5")) throw new Error("Story or export differs from the build.");
  if (report.audit?.issues?.length !== 0) throw new Error("Export audit incomplete or failed.");
  const source = parseSource(sourcePath);
  const beats = source.scenes.flatMap(scene => scene.beats.map((beat,index) => ({scene:scene.id, provider:scene.provider, beat,index})));
  if (report.beats.length !== beats.length || report.scenes.length !== source.scenes.length) throw new Error("Incomplete scene or narration evidence.");
  const inputs = new Map<string,string>();
  for (const input of [...report.sourceInputs, ...report.scenes.flatMap((s: {inputs?: unknown[]}) => s.inputs ?? [])]) {
    if (input.optional && input.digest === null) {
      // Only an absent optional source observation can verify absence.
      if (!(source.resolvedInputs ?? []).some(item => item.path === resolve(root,input.path) && item.digest === null)) throw new Error("Changed optional input: "+input.path);
      continue;
    }
    if (!input.digest || (inputs.has(input.path) && inputs.get(input.path) !== input.digest)) throw new Error("Conflicting input: "+input.path);
    inputs.set(input.path,input.digest);
  }
  for (const [path,digest] of inputs) if (digest !== await fileDigest(resolve(root,path))) throw new Error("Changed scene input: "+path);
  for (const observed of source.resolvedInputs ?? []) {
    if (!report.sourceInputs.some((input: {path:string;digest:string|null;optional?:boolean}) =>
      input.optional && resolve(root,input.path) === observed.path && input.digest === observed.digest)) throw new Error("Unbound scene input: "+observed.path);
  }
  let verified = 0;
  for (const [i,{scene,provider,beat,index}] of beats.entries()) {
    const actual = report.beats[i];
    if (actual.scene !== scene || actual.index !== index || actual.text !== beat.text || actual.moment !== beat.moment || !actual.audioKey ||
        !Number.isFinite(actual.start) || !Number.isFinite(actual.localStart) || !(actual.measuredDuration > 0) || !(actual.spoken > 0)) throw new Error("Missing measured narration: "+scene+"/b"+(index+1));
    if (beat.moment && provider !== "video" && (actual.observation?.status !== "verified" || !actual.observation.frames?.length)) throw new Error("Unverified scene moment: "+beat.moment);
    if (beat.focus) {
      if (actual.observation?.status !== "verified" || actual.observation.target !== beat.focus.target ||
          actual.observation.expression !== beat.focus.expression || !actual.observation.frames?.length) throw new Error("Unverified focus: "+scene+"/b"+(index+1));
    }
    if (beat.focus || (beat.moment && provider !== "video")) verified++;
  }
  return {status:"verified", outputMd5:report.outputMd5, beats:beats.length, verified};
}
