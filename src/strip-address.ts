import type { StripCue } from "./strip.js";
import type { StripFrame } from "./strip-sheet.js";

export interface FrameStrip {
  contract: "frame-strip/1";
  fps: number;
  cues: StripCue[];
  frames: (StripFrame & { active: StripCue[]; digest: string })[];
}
export interface FrameAddress {
  scene: string;
  frame: number;
  at?: number;
  time?: number;
  object?: string;
  side?: "current" | "previous";
  progress?: number;
  kind?: string;
  id?: string;
}
type Frame = FrameStrip["frames"][number];
type Unresolved = { status: "missing" | "ambiguous" | "unstable"; reason: string };
export type FrameMatch = Unresolved | {status:"matched"; frame:Frame; time:number; error:number};

function problem(count:number, item:string):Unresolved {
  return count > 1 ? {status:"ambiguous", reason:"More than one " + item + ". Use unique names or choose an exact frame."}
    : {status:"missing",reason:"No matching " + item + ". Check the edit and sample that interval."};
}

function sameEvent(a:StripCue, b:Pick<FrameAddress,"scene"|"kind"|"id">) {
  return a.scene === b.scene && a.kind === b.kind && a.id === b.id;
}

export function namedCue(cue:StripCue) {
  return Boolean(cue.scene && (cue.kind === "beat" ? cue.named ?? !/^b\d+$/.test(cue.id) :
    cue.kind !== "music" && (cue.kind !== "sound" || cue.named)));
}

function countObject(frame: Frame, name:string) {
  return frame.objects.filter(box => box.id === name).length;
}

function exact(rows:Frame[], address:FrameAddress) {
  return rows.filter(row => row.scene === address.scene && row.frame === address.frame);
}

/** Resolve the original sample first. Never reinterpret a stale named address as a frame number. */
export function locateFrame(origin:FrameStrip, current:FrameStrip, address:FrameAddress):FrameMatch {
  if ([origin,current].some(s=>s?.contract !== "frame-strip/1" || !Array.isArray(s.frames) || !Array.isArray(s.cues)
    || !Number.isFinite(s.fps) || s.fps <= 0)) throw new Error("Use the two frames --strip JSON manifests.");
  const original = exact(origin.frames,address);
  if (original.length !== 1) return problem(original.length,"original sample");
  const source = original[0]!;
  if (address.at !== undefined && !(Math.abs(address.at-source.at)<1e-7) ||
      address.time !== undefined && !(Math.abs(address.time-source.time)<1e-7)) return problem(0,"original time");
  let samples: Frame[];
  let time: number;
  if (address.kind !== undefined || address.id !== undefined) {
    const matching = (cue:StripCue) => sameEvent(cue,address);
    const selected = source.active.filter(matching);
    if (selected.length!==1) return problem(selected.length,"active original cue");
    if (!namedCue(selected[0]!)) return {status:"unstable",reason:"Name the event or narration moment before comparing edits."};
    const identified = (cue:StripCue)=>matching(cue) && namedCue(cue);
    const from = origin.cues.filter(identified), to = current.cues.filter(identified);
    if (from.length !== 1) return problem(from.length,"original cue");
    if (to.length !== 1) return problem(to.length,"destination cue");
    const a = from[0]!, b = to[0]!;
    const fraction = a.start === a.end ? 0 : (source.time-a.start)/(a.end-a.start);
    if (address.progress !== undefined && !(address.progress >= 0 && address.progress <= 1 &&
      Math.abs(address.progress-fraction) <= 1e-6)) return problem(0,"original progress");
    time = b.start + fraction*(b.end-b.start);
    const candidates = current.frames.filter(f=>f.scene===address.scene && f.active.some(identified));
    let closest = Infinity;
    samples = [];
    for (const frame of candidates) {
      const distance = Math.abs(frame.time-time);
      if (distance < closest-1e-8) { samples = []; closest = distance; }
      if (Math.abs(distance-closest)<1e-8) samples.push(frame);
    }
  } else {
    samples = exact(current.frames,address).filter(f=>Math.abs(f.at-source.at)<1e-8);
    time = samples[0]?.time ?? source.time;
  }
  if (samples.length > 1) return {
    status:"ambiguous", reason:"Several samples are equally close. Sample the destination at the intended time.",
  };
  if (!samples.length) return problem(0,"destination sample");
  const frame = samples[0]!;
  if (address.object !== undefined) {
    for (const f of [source,frame]) {
      const count = countObject(f,address.object);
      if (count !== 1) return problem(count,"object " + address.object);
    }
  }
  return {status:"matched",frame,time,error:frame.time-time};
}

export function alignSample(origin:FrameStrip, current:FrameStrip, frame:Frame):FrameMatch {
  const cues = frame.active.filter(c=>c.scene===frame.scene && namedCue(c));
  // A caption can share its voice's id. The voice owns that address.
  const primary = cues.filter(c=>c.kind!=="caption" || !cues.some(a=>a.kind!=="caption" && a.id===c.id));
  if (!primary.length) return {status:"missing", reason:"No named cue here. Name the moment or compare by scene time."};
  if (primary.length > 1) return {
    status:"ambiguous", reason:"Cues overlap. Use locateFrame with the intended cue’s kind and id.",
  };
  const {kind,id}=primary[0]!;
  return locateFrame(origin,current,{scene:frame.scene,frame:frame.frame,kind,id});
}

export function cueChanges(before:StripCue[], after:StripCue[]) {
  const index = (cues:StripCue[]) => {
    const groups = new Map<string,StripCue[]>();
    for (const c of cues) {
      const key = JSON.stringify([c.scene,c.kind,c.id,namedCue(c)]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key)!.push(c);
    }
    return groups;
  };
  const old = index(before), now = index(after);
  return [...new Set([...old.keys(),...now.keys()])].flatMap(key=>{
    const a=old.get(key) ?? [], b=now.get(key) ?? [];
    const cue=b[0] ?? a[0]!;
    const {scene,kind,id}=cue;
    const changes:string[]=[];
    if (a.length>1 || b.length>1) changes.push("ambiguous");
    else if (!a.length || !b.length) changes.push(a.length ? "removed" : "added");
    else {
      const x=a[0]!, y=b[0]!;
      if (Math.abs(x.start-y.start)>1e-8 || Math.abs(x.end-y.end)>1e-8) changes.push("time");
      if (x.speaker!==y.speaker || x.text!==y.text) changes.push("content");
      if (x.audio && y.audio && x.audio!==y.audio) changes.push("audio");
      if (!!x.audio!==!!y.audio) changes.push("audio-unverified");
      if (x.timing!==y.timing) changes.push("timing");
    }
    return changes.length ? [{scene,kind,id,...(kind==="beat" && {named:namedCue(cue)}),changes}] : [];
  });
}
