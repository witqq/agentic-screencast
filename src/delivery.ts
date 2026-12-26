import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { eventReceipt, parseEvents, resolveEvents } from "./events.js";
import type { MixReport } from "./mix.js";
import { recordingPath } from "./voice/recorded.js";
import type { VoiceData } from "./voice/types.js";
import { speechPlan } from "./speech-plan.js";
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { emojiFile, emojiIn } from "./emoji.js";
import { emojiTexts } from "./stage-assets.js";
import { slideDestination } from "./generate.js";
import { toPitch } from "./source.js";
import { materialFileOf, sourceOverlay, parseSceneMusic, parseSfx, parseSource, specOf, speechLeadOf, type Source } from "./source.js";
import { declaredPaths, imageList } from "./material-paths.js";
import { parseTransition } from "./transition.js";
import { hasCompleteFilmAudit, type FilmAudit } from "./film-audit.js";

export async function fingerprint(path:string):Promise<string|null> {
  const stat = lstatSync(path,{throwIfNoEntry:false});
  if (!stat) return null;
  if (stat.isFile()) return fileDigest(path);
  if (!stat.isDirectory() || !path.endsWith(".stills")) throw new Error("Choose another output. Protected path: " + path);
  const items = [];
  for (const name of readdirSync(path).sort()) {
    const file = join(path,name);
    if (!lstatSync(file).isFile()) throw new Error("Unexpected entry in stills: " + name);
    items.push([name,await fileDigest(file)]);
  }
  return createHash("sha256").update(JSON.stringify(items)).digest("hex");
}

export function intact(report:Record<string,unknown>) {
  const {integrity,...body} = report;
  return typeof integrity === "string" && createHash("sha256").update(JSON.stringify(body)).digest("hex") === integrity;
}

export async function fileDigest(file: string, algorithm = "sha256"): Promise<string> {
  const digest = createHash(algorithm);
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
}

function eventFiles(fields: Record<string,string>) {
  return fields.events ? parseEvents(fields.events).flatMap(cue => cue.file ?? []) : [];
}

/** A preview must protect omitted takes without resolving marks or mounting pages. */
export function declaredMaterials(source: Source) {
  const paths = new Set(source.alternateMaterials);
  for (const input of source.resolvedInputs ?? []) paths.add(relative(source.dir, input.path));
  for (const scene of source.scenes) {
    for (const [key,value] of Object.entries(scene.fields))
      for (const path of declaredPaths(key,value)) paths.add(path);
    const field = specOf(scene,source.providers).fileField;
    if (field && scene.fields[field]) paths.add(scene.fields[field]!);
  }
  for (const path of [source.music?.file,source.pip?.file,...(source.sfx ?? []).map(c=>c.file)]) if(path)paths.add(path);
  return [...paths].map(path=>({path}));
}

function materialInputs(source: Source): Set<string> {
  const files = new Set<string>();
  for (const file of [source.music?.file, source.pip?.file, ...(source.sfx ?? []).map(cue => cue.file)]) if (file) files.add(file);
  for (const [index, scene] of source.scenes.entries()) {
    for (const file of eventFiles(scene.fields)) files.add(file);
    const spec = specOf(scene, source.providers);
    if (spec.fileField) files.add(materialFileOf(source, scene, spec).file);
    if (scene.fields.overlay) {
      const overlay = sourceOverlay(source,scene,scene.fields.overlay);
      for (const sticker of overlay.stickers ?? []) if (sticker.image) files.add(sticker.image);
    }
    if (scene.provider === "slides") {
      for (const field of ["file", "image", "fill", "after", "data"]) {
        const path = scene.fields[field];
        if (path) files.add(path);
      }
      for (const image of imageList(scene.fields.images ?? "")) files.add(image);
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
  return files;
}

// Preserve failed lookups as well: a new local glyph takes precedence over a bundled fallback.
function customGlyphs(source: Source) {
  const files = new Set<string>();
  if (source.emoji) {
    const dirs = [resolve(source.dir,source.emoji.dir)];
    for (const scene of toPitch(source,slideDestination(source).generated).scenes) {
      const texts = emojiTexts(scene,source.dir);
      for (const item of scene.spotlight ?? []) if (item.card) texts.push(item.card.title,item.card.body ?? "");
      for (const glyph of new Set(texts.flatMap(emojiIn))) emojiFile(glyph,dirs,file=>files.add(file));
    }
  }
  return files;
}

export async function sceneSourceInputs(source: Source, compilerFiles: string[], voice: VoiceData) {
  const files = materialInputs(source);
  // Report's compiler lists its source entries and partials independently of the direct materials.
  for (const file of compilerFiles) files.add(relative(source.dir, file));
  const rules = voice.rules ?? source.pronounce;
  const usesRules = source.scenes.some(scene => scene.beats.some(beat => beat.speech === undefined));
  if (usesRules && typeof rules === "string" && rules && !["ru-latin", "ru-abbr"].includes(rules)) files.add(rules);
  if (voice.engine === "recorded") {
    for (const scene of speechPlan(source,voice).scenes) for (const beat of scene.beats) files.add(relative(source.dir,recordingPath(beat.speech,voice)));
  }
  const missing = [...files].filter(path=>!existsSync(resolve(source.dir,path)));
  if (missing.length) throw new Error(missing.map(path=>{
    const ids = source.scenes.filter(s=>Object.values(s.fields).includes(path)).map(s=>s.id);
    return (ids.join(", ") || "film") + ": missing " + path + ". Restore the material or update its source path.";
  }).join("\n"));
  const required = await Promise.all([...files].map(async path => ({path, digest: await fileDigest(resolve(source.dir, path))})));
  const glyphs=await Promise.all([...customGlyphs(source)].map(async file=>({
    path:relative(source.dir,file),digest:existsSync(file)?await fileDigest(file):null,optional:true,
  })));
  const resolved = (source.resolvedInputs ?? []).map(input => ({
    path: relative(source.dir, input.path), digest: input.digest, ...(input.required ? {} : {optional:true}),
  }));
  return [...required, ...glyphs, ...resolved];
}

export async function verifyDelivery(sourcePath: string, film: string) {
  const report = JSON.parse(await readFile(film.replace(/\.[^./]+$/, "") + ".report.json", "utf8"));
  const verified = await verifyDeliveryReport(sourcePath, film, report);
  return {...verified.receipt,decision:report.result};
}

export function buildEdition(report: { lang?: string; format?: string }) {
  return { lang: report.lang ?? "", format: report.format };
}

function validSceneTimeline(scenes: Array<{ frames: number; start: number; end: number }>, expected: FilmAudit["expected"]): boolean {
  const frameTime = 1 / expected.fps;
  const tolerance = frameTime + 0.002;
  if (Math.abs(scenes[0]!.start) > 0.002 || Math.abs(scenes.at(-1)!.end - expected.duration) > tolerance) return false;
  return scenes.every(({ frames, start, end }, index) => {
    const previous = scenes[index - 1];
    return Number.isInteger(frames) && frames > 0 && Number.isFinite(start) && Number.isFinite(end) &&
      end > start && Math.abs(end - start - frames * frameTime) <= 0.002 &&
      (!previous || (start >= previous.start && start <= previous.end + 0.002 && end > previous.end));
  });
}

interface BeatTime { start: number; localStart: number; spoken: number; measuredDuration: number }
const REPORT_TIME_TOLERANCE = 0.002; // Scene and film times are reported to the nearest millisecond.

function validBeatTime(beat: BeatTime, scene: { start: number; end: number }, expectedLocalStart: number): boolean {
  const { start, localStart, spoken, measuredDuration } = beat;
  const close = (a: number, b: number): boolean => Math.abs(a - b) <= REPORT_TIME_TOLERANCE;
  return Number.isFinite(start) && Number.isFinite(localStart) && localStart >= 0 &&
    Number.isFinite(measuredDuration) && measuredDuration > 0 &&
    Number.isFinite(spoken) && spoken > 0 && close(spoken, measuredDuration) &&
    close(start, scene.start + localStart) && close(localStart, expectedLocalStart) &&
    start + measuredDuration <= scene.end + REPORT_TIME_TOLERANCE;
}

export async function verifyDeliveryReport(sourcePath: string, film: string, report: ReturnType<typeof JSON.parse>, staged = false) {
  const root = dirname(resolve(sourcePath));
  if (report.contract !== "scene-beats/1" || report.only || !Array.isArray(report.sourceInputs)) throw new Error("Current full build receipt required.");
  if (report.storySha256 !== await fileDigest(sourcePath) || report.outputMd5 !== await fileDigest(film, "md5")) throw new Error("Story or export differs from the build.");
  if (report.srt || report.srtSha256) {
    const track = film.replace(/\.[^./]+$/u, "") + ".srt";
    if (!report.srtSha256 || report.srtSha256 !== await fileDigest(track)) throw new Error("Subtitle file differs from the build.");
  }
  if (!hasCompleteFilmAudit(report.audit)) {
    throw new Error("Export audit incomplete or failed.");
  }
  const source = parseSource(sourcePath, buildEdition(report));
  const beats = source.scenes.flatMap((scene, sceneIndex) =>
    scene.beats.map((beat,index) => ({ scene: scene.id, sceneIndex, provider: scene.provider, beat, index })));
  if (!Array.isArray(report.beats) || report.beats.length !== beats.length ||
      !Array.isArray(report.scenes) || report.scenes.length !== source.scenes.length) throw new Error("Incomplete scene or narration evidence.");
  if (source.scenes.some((scene, index) => report.scenes[index]?.id !== scene.id)) throw new Error("Scene evidence differs from the story.");
  if (!validSceneTimeline(report.scenes, report.audit.expected)) throw new Error("Scene durations differ from the audited timeline.");
  let needsSubtitles = beats.length > 0;
  const voices: NonNullable<MixReport["voices"]> = report.audio?.voices ?? [];
  let voiceIndex = 0;
  for (const [index, scene] of source.scenes.entries()) {
    const row = report.scenes[index];
    if (!scene.fields.events && row.events === undefined) continue;
    const eventCues = scene.fields.events ? parseEvents(scene.fields.events) : [];
    const timings: BeatTime[] = report.beats.filter((beat: {scene:string}) => beat.scene === scene.id);
    const events = resolveEvents({ beats: scene.beats, eventCues }, {
      starts: timings.map(b => b.localStart), ends: timings.map(b => b.localStart + b.measuredDuration),
    }, root);
    if (!isDeepStrictEqual(row.events ?? [], eventReceipt(eventCues, events)) ||
      events.some(e => Math.max(e.end, e.caption?.end ?? 0) > row.end - row.start + REPORT_TIME_TOLERANCE))
      throw new Error("Scene event or caption evidence differs from the story: " + scene.id);
    if (report.audit.expected.audio) for (const event of events) {
      if (!event.speaker || !event.levels) continue;
      const mixed = voices[voiceIndex++];
      if (!mixed || mixed.scene !== scene.id || mixed.id !== event.id ||
        !Number.isFinite(mixed.at) || !Number.isFinite(mixed.end) ||
        Math.abs(row.start + event.start - mixed.at) > REPORT_TIME_TOLERANCE ||
        Math.abs(row.start + event.end - mixed.end) > REPORT_TIME_TOLERANCE)
        throw new Error("Missing or inconsistent local voice in mix: " + scene.id + "/" + event.id);
    }
    needsSubtitles ||= events.some(e => e.caption);
  }
  if (voiceIndex !== voices.length) throw new Error("Unexpected local voice in mix.");
  if (source.captions?.srt && needsSubtitles && !(report.srt && report.srtSha256)) throw new Error("Missing subtitle evidence.");
  const glyphs=customGlyphs(source);
  const inputs = new Map<string,string>();
  for (const input of [...report.sourceInputs, ...report.scenes.flatMap((s: {inputs?: unknown[]}) => s.inputs ?? [])]) {
    if (input.optional && input.digest === null) {
      // Only an absent optional source observation can verify absence.
      if (glyphs.has(resolve(root,input.path)) && !existsSync(resolve(root,input.path))) continue;
      if (!(source.resolvedInputs ?? []).some(item => item.path === resolve(root,input.path) && item.digest === null)) throw new Error("Changed optional input: "+input.path);
      continue;
    }
    if (!input.digest || (inputs.has(input.path) && inputs.get(input.path) !== input.digest)) throw new Error("Conflicting input: "+input.path);
    inputs.set(input.path,input.digest);
  }
  for (const file of glyphs) {
    if (!report.sourceInputs.some((input:{path:string;optional?:boolean;digest:string|null}) =>
        input.optional && resolve(root,input.path)===file && (input.digest!==null)===existsSync(file))) {
      throw new Error("Unbound emoji input: "+relative(root,file));
    }
  }
  for (const path of materialInputs(source)) if (!inputs.has(path)) throw new Error("Unbound scene input: "+path);
  for (const [path,digest] of inputs) if (digest !== await fileDigest(resolve(root,path))) throw new Error("Changed scene input: "+path);
  for (const observed of source.resolvedInputs ?? []) {
    if (!report.sourceInputs.some((input: {path:string;digest:string|null;optional?:boolean}) =>
      (observed.required ? !input.optional : input.optional) &&
      resolve(root,input.path) === observed.path && input.digest === observed.digest)) throw new Error("Unbound scene input: "+observed.path);
  }
  let verified = 0;
  for (const [i,{scene,sceneIndex,provider,beat,index}] of beats.entries()) {
    const actual = report.beats[i];
    const previous = index ? report.beats[i - 1] : undefined;
    const expectedLocalStart = previous ? previous.localStart + previous.measuredDuration :
      speechLeadOf(source.scenes[sceneIndex]!.fields.speechAt);
    if (actual.scene !== scene || actual.index !== index || actual.text !== beat.text ||
        actual.moment !== beat.moment || !actual.audioKey ||
        !validBeatTime(actual, report.scenes[sceneIndex], expectedLocalStart)) {
      throw new Error("Missing or inconsistent measured narration: " + scene + "/b" + (index + 1));
    }
    const frames: unknown = actual.observation?.frames;
    const fps = report.audit.expected.fps;
    const observed = actual.observation?.status === "verified" && Array.isArray(frames) && frames.length > 0 &&
      frames.every(frame => Number.isInteger(frame) && frame >= 0 && frame < report.audit.expected.frames &&
        frame / fps >= actual.start - REPORT_TIME_TOLERANCE &&
        frame / fps < actual.start + actual.measuredDuration + REPORT_TIME_TOLERANCE);
    if (beat.moment && provider !== "video" && !observed) throw new Error("Unverified scene moment: "+beat.moment);
    if (beat.focus) {
      if (!observed || actual.observation.target !== beat.focus.target ||
          actual.observation.expression !== beat.focus.expression ||
          (beat.focus.alsoVisible && (JSON.stringify(actual.observation.alsoVisible) !== JSON.stringify(beat.focus.alsoVisible) ||
            actual.measuredDuration + REPORT_TIME_TOLERANCE < (beat.focus.minSeconds ?? 0))) ||
          (beat.focus.hold && new Set(actual.observation.frames).size < 2)) throw new Error("Unverified focus: "+scene+"/b"+(index+1));
    }
    if (beat.focus || (beat.moment && provider !== "video")) verified++;
  }
  if (!staged && (!intact(report) || !["draft","ready"].includes(report.result?.status) ||
      report.result.outputMd5 !== report.outputMd5 || report.artifacts?.[resolve(film).split(/[\\/]/).at(-1)!] !== await fileDigest(film)))
    throw new Error("Export decision or report changed. Rebuild the film from the original source.");
  if (!staged) {
    const stem = basename(film).replace(/\.mp4$/i,"");
    for (const suffix of [".chapters.vtt",".stills",".srt"]) {
      const name = stem+suffix;
      if ((report.artifacts[name] ?? null) !== await fingerprint(resolve(dirname(film),name)))
        throw new Error("Export companion differs from the accepted build: " + name);
    }
  }
  return { source, receipt: { status:"verified", outputMd5:report.outputMd5, beats:beats.length, verified } };
}
