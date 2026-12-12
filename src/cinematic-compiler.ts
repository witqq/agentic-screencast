import { cinematicEvent, isCinematicClip, type CinematicDirection, type CinematicEventName, type CinematicScenePlan, type CinematicSeam, type CinematicSoundPolicy } from "./cinematic.js";
import type { Captions } from "./source.js";
import { CAMERA_MIN_DURATION, CAMERA_MIN_HOLD, CAMERA_MIN_MOVE, type Kinetic, type OverlayAction, type OverlayAnchor, type OverlayCamera, type SceneOverlay } from "./overlay.js";
import type { SpeedStep } from "./speed.js";
import type { Transition } from "./transition.js";
import { fitScale } from "./camera.js";

export type { CinematicSoundPolicy } from "./cinematic.js";

export interface CinematicDirectionProfile {
  composition: "full-bleed" | "poster" | "console" | "column";
  theme: "noir" | "synthwave" | "terminal" | "calm-paper" | "blueprint" | "daylight" | "aurora";
  captions: Captions;
  camera: Pick<OverlayCamera, "scale" | "move" | "return" | "ring" | "dim">;
  kinetic: Kinetic;
  highlight: "glint" | "pulse" | "sparks" | "confetti";
  sound: CinematicSoundPolicy;
}

export const DIRECTION_PROFILES: Record<CinematicDirection, CinematicDirectionProfile> = {
  "product-cinema": {
    composition: "full-bleed", theme: "noir",
    captions: { style: "karaoke", look: "plate", position: "auto" },
    camera: { scale: 1.35, move: 0.9, return: 1, ring: false, dim: 0 },
    kinetic: "rise", highlight: "glint",
    sound: { accent: "impact", music: "pulse", duck: 16, level: -24 },
  },
  "kinetic-poster": {
    composition: "poster", theme: "synthwave",
    captions: { style: "subtitle", look: "outline", position: "auto" },
    camera: { scale: 1.15, move: 0.35, return: 0.4, ring: true, dim: 0.8 },
    kinetic: "bounce", highlight: "sparks",
    sound: { accent: "hit", music: "drive", duck: 8, level: -18 },
  },
  "warm-terminal": {
    composition: "console", theme: "terminal",
    captions: { style: "subtitle", look: "plate", position: "auto" },
    camera: { scale: 1.3, move: 1.2, return: 1.1, ring: true, dim: 0.5 },
    kinetic: "rise", highlight: "pulse",
    sound: { accent: "key", music: "groove", duck: 18, level: -28 },
  },
  editorial: {
    composition: "column", theme: "calm-paper",
    captions: { style: "subtitle", look: "plate", position: "auto" },
    camera: { scale: 1.1, move: 1.4, return: 1.2, ring: true, dim: 0.2 },
    kinetic: "blur", highlight: "glint",
    sound: { accent: "page", music: "room", duck: 22, level: -30 },
  },
  technical: {
    composition: "console", theme: "blueprint",
    captions: { style: "subtitle", look: "plate", position: "auto" },
    camera: { scale: 1.25, move: 1, return: 1, ring: false, dim: 0.1 },
    kinetic: "split", highlight: "glint",
    sound: { accent: "key", music: "groove", duck: 20, level: -29 },
  },
  pitch: {
    composition: "poster", theme: "daylight",
    captions: { style: "karaoke", look: "plate", position: "auto" },
    camera: { scale: 1.2, move: 0.7, return: 0.8, ring: false, dim: 0.2 },
    kinetic: "zoom", highlight: "sparks",
    sound: { accent: "impact", music: "pulse", duck: 14, level: -22 },
  },
  "vertical-burst": {
    composition: "poster", theme: "aurora",
    captions: { style: "subtitle", look: "outline", position: "auto" },
    camera: { scale: 1.18, move: 0.35, return: 0.4, ring: true, dim: 0.6 },
    kinetic: "fly", highlight: "confetti",
    sound: { accent: "hit", music: "drive", duck: 8, level: -18 },
  },
};

export interface CompiledCinematicScene {
  id: string;
  kind: CinematicScenePlan["kind"];
  direction: CinematicDirection;
  source: string;
  duration: number;
  composition: CinematicDirectionProfile["composition"];
  theme: CinematicDirectionProfile["theme"];
  captions: Captions;
  overlay: SceneOverlay;
  clip?: { trim: { from: number; to: number }; speed: SpeedStep[] };
  sound: CinematicSoundPolicy & { on: CinematicEventName | "none"; at: number; anchor: string };
}

/** An easing mode alone has no content for the overlay renderer. */
export function cinematicOverlay(overlay: SceneOverlay): SceneOverlay | undefined {
  return Object.values(overlay).some(value => Array.isArray(value) && value.length) ? overlay : undefined;
}

function anchor(plan: CinematicScenePlan, target: string): OverlayAnchor {
  const area = plan.material.targets?.[target]?.area;
  if (area) return { area };
  if (isCinematicClip(plan.material.source)) return {};
  return { target: domTarget(target) };
}

function anchored<T>(plan: CinematicScenePlan, target: string, cue: T & OverlayAnchor): T[] {
  const where = anchor(plan, target);
  return where.target || where.area ? [{ ...cue, ...where } as T] : [];
}

function camera(plan: CinematicScenePlan, profile: CinematicDirectionProfile, at: number, targets: string[], available: number): OverlayCamera | null {
  const anchors = targets.map(target => anchor(plan, target));
  if (anchors.some(where => !where.target && !where.area)) return null;
  let where: OverlayAnchor;
  if (anchors.length === 1) where = anchors[0]!;
  else if (anchors.every(candidate => candidate.area)) {
    const areas = anchors.map(candidate => candidate.area!);
    const left = Math.min(...areas.map(area => area[0]));
    const top = Math.min(...areas.map(area => area[1]));
    const right = Math.max(...areas.map(area => area[0] + area[2]));
    const bottom = Math.max(...areas.map(area => area[1] + area[3]));
    where = { area: [left, top, Number((right - left).toFixed(12)), Number((bottom - top).toFixed(12))] };
  } else if (anchors.every(candidate => candidate.target)) {
    where = { target: anchors.map(candidate => candidate.target).join(", ") };
  } else return null;
  const move = Math.max(CAMERA_MIN_MOVE, Math.min(profile.camera.move ?? 0.9, available - CAMERA_MIN_HOLD));
  return {
    at, ...where,
    ...profile.camera,
    ...(where.area ? { scale: Math.max(1, Math.min(profile.camera.scale ?? 1, fitScale(where.area[2], where.area[3]))) } : {}),
    move, hold: Math.max(CAMERA_MIN_HOLD, available - move), keep: true,
  };
}

function domTarget(target: string): string {
  return `[data-cinematic-target="${target.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"]`;
}

function materialActions(plan: CinematicScenePlan, profile: CinematicDirectionProfile): OverlayAction[] {
  if (isCinematicClip(plan.material.source)) return [];
  const actions: OverlayAction[] = [];
  const kind = plan.effects === false ? undefined : plan.kind;
  for (const cue of plan.events.filter(event => event.name !== "outro")) {
    const target = domTarget(cue.target);
    const final = cue.name === "result";
    if (kind === "reveal") {
      actions.push({ at: cue.at, target, kind: final ? "open" : "class",
        class: cue.name === "intro" ? "is-intro" : final ? "is-result" : "is-revealed" });
    } else if (kind === "transformation") {
      if (cue.name !== "intro") actions.push({ at: cue.at, target, kind: final ? "open" : "class",
        class: final ? "is-transformed" : "is-transforming" });
    } else if (kind === "assembly") {
      if (cue.name !== "intro") actions.push({ at: cue.at, target, kind: final ? "open" : "class",
        class: final ? "is-assembled" : "is-assembling", glide: `${target} > *` });
    } else if (kind === "proof") {
      if (cue.name === "intro") actions.push({ at: cue.at, target, kind: "class", class: "is-intro" });
      else actions.push({ at: cue.at, target, kind: "open", class: final ? "is-result" : "is-proven" });
    } else if (kind === "mechanism") {
      if (cue.name !== "intro") actions.push({ at: cue.at, target, kind: final ? "open" : "class",
        class: final ? "is-complete" : "is-active" });
    } else if (kind === "contrast" && cue.name !== "intro") {
      actions.push({ at: cue.at, target, kind: final ? "open" : "class",
        class: final ? "is-contrasted" : "is-contrasting", glide: `${target} > *` });
    }
    if (cue.motion === "kinetic" && (cue.name !== "result" || plan.beats.length > 1))
      actions.push({ at: cue.at, target, kind: "kinetic", style: profile.kinetic });
  }
  return actions;
}

function compileClip(plan: CinematicScenePlan, fps = 25): CompiledCinematicScene["clip"] {
  if (!isCinematicClip(plan.material.source)) return undefined;
  const marked = plan.beats.filter(beat => beat.clipAt !== null)
    .map(beat => ({ at: beat.start, source: beat.clipAt! }));
  if (!marked.length) return undefined;
  const speed: SpeedStep[] = [];
  const first = marked[0]!;
  if (first.at > 0) speed.push({ at: 0, hold: first.at });
  for (const [index, current] of marked.slice(0, -1).entries()) {
    const next = marked[index + 1]!;
    const sourceDuration = next.source - current.source;
    const filmDuration = next.at - current.at;
    if (sourceDuration > 0 && filmDuration > 0) {
      speed.push({ from: current.source - first.source, to: next.source - first.source, rate: sourceDuration / filmDuration });
    } else if (filmDuration > 0) {
      speed.push({ at: current.source - first.source, hold: filmDuration });
    }
  }
  const last = marked.at(-1)!;
  if (plan.duration > last.at) speed.push({ at: last.source - first.source, hold: plan.duration - last.at });
  return {
    trim: { from: first.source, to: last.source + 1 / fps },
    speed: speed.filter(step => !("rate" in step) || Math.abs(step.rate - 1) > 1e-9),
  };
}

export function compileCinematicScene(plan: CinematicScenePlan, fps = 25): CompiledCinematicScene {
  const profile = DIRECTION_PROFILES[plan.direction];
  const intro = cinematicEvent(plan, "intro");
  const action = cinematicEvent(plan, "action") ?? intro;
  const result = cinematicEvent(plan, "result") ?? action;
  const actionAt = action?.at ?? 0;
  const resultAt = result?.at ?? plan.duration;
  const target = action?.target ?? result?.target;
  const resultTarget = result?.target ?? target;
  const hold = Math.max(0.8, resultAt - actionAt);
  const overlay: SceneOverlay = { ease: plan.direction === "warm-terminal" || plan.direction === "technical" ? "standard" : "expressive" };
  const cues = plan.events.filter(event => event.name !== "outro")
    .filter((cue, index, all) => index === 0 || cue.at !== all[index - 1]!.at || cue.target !== all[index - 1]!.target);
  // A group contains either authored inspections or inferred moves. An
  // optional target must never change the address or timing of an inspection.
  const groups: { at: number; explicit: boolean; targets: Set<string> }[] = [];
  const tooShort = (seconds: number) => seconds < CAMERA_MIN_DURATION - 1e-9;
  for (const cue of cues) {
    const explicit = cue.motion === "inspect";
    if (!explicit && (cue.motion || plan.effects === false || (cue.name === "intro" && cues.length > 1))) continue;
    const previous = groups.at(-1);
    if (previous && (tooShort(cue.at - previous.at) || tooShort(plan.duration - cue.at))) {
      if (previous.explicit === explicit) previous.targets.add(cue.target);
      if (previous.explicit || !explicit) continue;
      groups.pop(); // Replace a conflicting automatic move at the requested time.
    } else if (previous && !explicit && !previous.explicit && previous.targets.size === 1 && previous.targets.has(cue.target)) {
      continue;
    }
    groups.push({ at: cue.at, explicit, targets: new Set([cue.target]) });
  }
  for (const [index, group] of groups.entries()) {
    const end = groups[index + 1]?.at ?? plan.duration;
    const available = end - group.at;
    const targets = [...group.targets];
    const focus = tooShort(available) ? null : camera(plan, profile, group.at, targets, available);
    if (focus) (overlay.camera ??= []).push(focus);
    else if (group.explicit) {
      throw new Error(`scene ${plan.id}: inspect cannot frame ${targets.join(", ")} together. Use areas for all targets or separate the moves by at least ${CAMERA_MIN_DURATION}s.`);
    }
  }

  if (plan.effects !== false && target && resultTarget) {
    if (plan.kind === "reveal" && !action?.motion) {
      overlay.glints = anchored(plan, target, { at: actionAt, hold: Math.min(1.2, hold) });
    } else if (plan.kind === "transformation" && !action?.motion) {
      overlay.marks = anchored(plan, resultTarget, { at: actionAt, kind: "arrow" as const, draw: Math.min(1, hold), hold });
    } else if (plan.kind === "assembly") {
      if (!action?.motion) overlay.pings = anchored(plan, target, { at: actionAt, hold });
      if (!result?.motion) overlay.marks = anchored(plan, resultTarget, { at: resultAt, kind: "circle" as const, hold: plan.tail });
    } else if (plan.kind === "mechanism" && !result?.motion) {
      overlay.glints = anchored(plan, resultTarget, { at: resultAt, hold: plan.tail });
    } else if (plan.kind === "contrast" && !result?.motion) {
      overlay.marks = anchored(plan, resultTarget, { at: resultAt, kind: "underline" as const, hold: plan.tail });
    }
  }
  const actions = materialActions(plan, profile);
  if (actions.length) {
    overlay.actions = actions;
    overlay.boops = cues.filter(cue => plan.effects !== false && cue.name !== "intro" && !cue.motion).map(cue => ({
      at: cue.at, target: domTarget(cue.target), kind: cue.name === "result" ? "pop" as const : "nod" as const,
    }));
  }
  for (const [index, cue] of cues.entries()) {
    if (cue.motion !== "highlight") continue;
    const cueHold = Math.max(0.4, (cues[index + 1]?.at ?? plan.duration) - cue.at);
    if (profile.highlight === "glint") {
      (overlay.glints ??= []).push(...anchored(plan, cue.target, { at: cue.at, hold: Math.min(1.2, cueHold) }));
    } else if (profile.highlight === "pulse") {
      if (isCinematicClip(plan.material.source)) {
        (overlay.pings ??= []).push(...anchored(plan, cue.target, { at: cue.at, hold: Math.min(1.2, cueHold) }));
      } else {
        (overlay.boops ??= []).push({ at: cue.at, target: domTarget(cue.target), kind: "pulse", hold: Math.min(1.2, cueHold) });
      }
    } else {
      (overlay.bursts ??= []).push(...anchored(plan, cue.target, {
        at: cue.at, kind: profile.highlight, hold: Math.min(1.2, cueHold),
      }));
    }
  }
  const sound = { ...profile.sound, ...(plan.sound === false ? { music: false, accent: false } as const : plan.sound) };
  const accent = action && action.motion !== "still" && sound.accent;
  return {
    id: plan.id, kind: plan.kind, direction: plan.direction, source: plan.material.source, duration: plan.duration,
    composition: profile.composition, theme: profile.theme, captions: { everywhere: true, ...profile.captions, ...plan.captions },
    overlay, clip: compileClip(plan, fps),
    sound: { ...sound, on: accent ? "action" : "none", at: actionAt,
      anchor: action ? `b${plan.beats.findIndex(beat => beat.start === actionAt) + 1}` : "0s" },
  };
}

export function compileCinematicTransition(seam: CinematicSeam): Transition {
  const element = seam.target ? domTarget(seam.target) : undefined;
  const surge: Record<CinematicDirection, string> = {
    "product-cinema": "whip", "kinetic-poster": "glitch", "warm-terminal": "tiles", editorial: "pixelate",
    technical: "wipe", pitch: "cube", "vertical-burst": "whip",
  };
  const dissolve: Record<CinematicDirection, string> = {
    "product-cinema": "blur", "kinetic-poster": "dots", "warm-terminal": "blur", editorial: "dots",
    technical: "blur", pitch: "blur", "vertical-burst": "pixelate",
  };
  const kind = seam.kind === "continuity" ? element ? "morph" : "push"
    : seam.kind === "reveal" ? "mask" : seam.kind === "scale" ? "zoom"
      : seam.kind === "surge" ? surge[seam.direction] : seam.kind === "dissolve" ? dissolve[seam.direction] : seam.kind;
  return {
    kind, duration: seam.duration,
    ...(element && ["morph", "mask", "zoom"].includes(kind) ? { element } : {}),
    ...(["push", "whip"].includes(kind) ? { direction: "right" as const } : {}),
  };
}
