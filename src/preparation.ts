import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { Generated } from "./generate.js";
import { spotlightItems } from "./spotlight.js";
import { freezeSecond } from "./scene-timing.js";
import type { PitchScene } from "./source.js";
import type { Pitch } from "./source.js";
import type { VoiceData } from "./voice/types.js";
import { fileDigest, sceneSourceInputs } from "./delivery.js";

/** Keep the author's reference alongside the area computed by the material provider. */
function targetBindings(scene: PitchScene, authored?:Record<string,string>) {
  const bindings: Array<{role:string; name?:string; target?:string; area?:number[]; point?:number[]; at?:unknown; space?:string}> = [];
  function visit(role:string, node:unknown, source:unknown) {
    if (!node || typeof node!=="object") return;
    const original = source && typeof source==="object" ? source as Record<string,unknown> : {};
    const item = node as Record<string,unknown>;
    const area = Array.isArray(item.area) ? item.area : undefined;
    const point = Array.isArray(item.point) ? item.point : undefined;
    const name = typeof original.area==="string" && original.area.startsWith("@") ? original.area.slice(1) : undefined;
    const target = typeof item.target==="string" ? item.target : undefined;
    if(area || point || target) bindings.push({role,name,target,area,point,at:item.at,
      space:area || point ? scene.video && scene.device && (role.startsWith("overlay.camera[") || role.startsWith("spotlight[")) ? "clip" : "frame" : undefined});
    for (const [key,value] of Object.entries(node)) {
      if (["magnet","drag","glide"].includes(key) && typeof value==="string") bindings.push({role:role+"."+key,target:value,at:item.at});
      if (value && typeof value==="object") visit(Array.isArray(node)?role+"["+key+"]":role+"."+key,value,original[key]);
    }
  }
  visit("overlay",scene.overlay,authored?.overlay && JSON.parse(authored.overlay));
  visit("spotlight",scene.spotlight,authored?.spotlight && spotlightItems(authored.spotlight));
  return bindings;
}

/** Only preparation knows the compiler's internal paths. Do not expose a pitch as a consumer API. */
export async function preparedScenes(g: Generated, source: string, voice: VoiceData) {
  const {src} = g;
  const pitch = JSON.parse(readFileSync(g.pitchFile, "utf8")) as Pitch;
  const local = (file: string) => relative(src.dir, resolve(src.dir, file));
  const signed = async (file: string) => ({path: local(file), digest: await fileDigest(resolve(src.dir, file))});
  const inputs = (await sceneSourceInputs(src, g.sourceFiles, voice)).map(input => ({...input, path:local(input.path)}));
  const scenes = await Promise.all(pitch.scenes.map(async (scene, i) => {
    const raw = src.scenes[i]!;
    if (raw.id !== scene.id) throw new Error("Prepared scene order changed");
    const film = src.cinematicFilm?.scenes.find(d => d.id === scene.id);
    const recorded = scene.video === true;
    const material = await signed(scene.page);
    const created = Object.hasOwn(g.pages, scene.id) && local(g.pages[scene.id]!) === material.path;
    const artifacts = created ? [material] : [];
    if (film) {
      if (scene.music?.file) artifacts.push(await signed(scene.music.file));
      for (const cue of scene.sfx ?? []) artifacts.push(await signed(cue.file));
    }
    const dependencies = (g.compilerInputs?.[scene.id] ?? []).map(local);
    for (const cue of scene.eventCues ?? []) if (cue.file && !dependencies.includes(local(cue.file))) dependencies.push(local(cue.file));
    const directed = g.direction?.find(d => d.id === scene.id);
    const sidecar = src.takes?.get(raw.id);
    const marks = film?.material.marks ?? sidecar?.marks;
    const bindings = targetBindings(scene,sidecar?.authored);
    const freezeRef = film?.freezeAt ?? scene.freezeMark;
    const slow = scene.spotlight?.filter(s => s.slow !== undefined);
    // Speech-bound slowdowns are resolved later. Keep a named stop in source time until then.
    const retimed = scene.speed?.length || (!scene.freezeMark && slow?.length);
    const freezeTimeBase = retimed ? "retimed-clip" : scene.trim ? "trimmed-clip" : "take-seconds";
    return {
      id: scene.id, provider: raw.provider, kind: film?.kind ?? raw.kind,
      ...(scene.eventCues ? { events: scene.eventCues } : {}),
      material: { ...material, recorded, generated: created }, artifacts, dependencies,
      ...(recorded ? {take:{path:sidecar && local(sidecar.path), marks:marks ?? {}, timeBase:"take-seconds", authored:sidecar?.authored, trim:scene.trim, speed:scene.speed, slow}} : {}),
      freezeAt:freezeSecond(scene, scene.speed), freezeMark:typeof freezeRef==="string" && freezeRef.startsWith("@") ? freezeRef : undefined,
      freezeTimeBase:scene.freezeAt===undefined ? undefined : freezeTimeBase,
      beats: scene.beats.map(({moment,focus},index) => {
        const beat=directed?.beats[index];
        const target = beat && directed?.events.find(event => event.at === beat.start)?.target;
        return {index, moment, focus, clipAt:beat?.clipAt, mark:beat?.mark, target, motion:beat?.motion};
      }),
      targets: {
        root:scene.focusRoot ?? scene.target, camera:scene.target, focus:scene.focus, mustRead:scene.mustRead,
        areas:film?.material.targets, bindings, autoZoom:scene.autoZoom,
        declared:[...new Set([...Object.keys(film?.material.targets ?? {}),
          ...(film?.beats.map(b=>b.target) ?? []), ...bindings.map(b=>b.name),
          ...scene.beats.flatMap(b=>[b.focus?.target,...(b.focus?.alsoVisible ?? [])])].filter(Boolean))],
      },
      evidence: {
        material: recorded ? "source" : "capture",
        expressions: !recorded && !film ? "check-required" : "unsupported",
        cameraProvesFocus: false, timing: "unmeasured",
      },
    };
  }));
  return {contract:"prepared-scenes/1", format:src.cinematicFilm ? "cinematic" : "markdown",
    source:await signed(resolve(source)), inputs, scenes, captureInputs:"deferred"};
}
