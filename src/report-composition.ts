/** Bind Report's directed objects to the existing Screencast speech clock. */
import { anchorSeconds } from "./spotlight.js";
type Moments = typeof anchorSeconds;
export interface BoundCue { at: number; composition: string; action: string; target: string }
declare global { interface Window { __scBoundCues?: BoundCue[] } }
interface CompositionControl {
  anchors(id?: string): string[];
  bind(resolve: (anchor: string) => number, id?: string, whole?: boolean): void;
}
export type SceneInspection = "bindings" | "frame" | "camera-invalid";
export type SceneMountIssue =
  | { reason: "camera-target-missing"; target: string }
  | { reason: "report-timing-invalid"; detail: string };
export function selectedComposition(selector: string | Element): string | null | undefined {
  const target = typeof selector === "string" ? document.querySelector(selector) : selector;
  if (!target) return null;
  return target.closest('[data-semantic="composition"]')?.getAttribute("data-composition-id") ?? undefined;
}
export function resolveSpeechAnchor(anchor: string, names: readonly (string|null|undefined)[], count: number): string {
  const [ordinal, name] = anchor.split("@");
  let resolved = ordinal!;
  if (name !== undefined) {
    const index = names.indexOf(name);
    if (index < 0 || names.lastIndexOf(name) !== index) throw new Error("Missing or ambiguous Report speech moment: "+name);
    resolved = resolved.replace(/^b\d+/u, "b" + (index + 1));
  }
  const beat = /^b(\d+)/u.exec(resolved);
  if (beat && Number(beat[1]) > count) throw new Error("Report cue "+anchor+" names a speech beat this scene does not have.");
  return resolved;
}
/** Injected after the stage, before the document; no author script or CSP edit. */
function installReportComposition(moment: Moments, scope: typeof selectedComposition, bindAnchor: typeof resolveSpeechAnchor): void {
  const host = window as unknown as {
    __stage: { mount(scene: unknown, inspection?: SceneInspection): SceneMountIssue | void };
    __reportComposition?: CompositionControl;
  };
  const mount = host.__stage.mount;
  let cameraStyle: HTMLStyleElement | undefined;
  host.__stage.mount = (raw, inspection) => {
    delete window.__scBoundCues;
    const control = host.__reportComposition;
    const selected = raw as { target?: string };
    const target = control && selected.target ? document.querySelector(selected.target) : null;
    // The interactive history is a sibling of the stage. Keep it out of
    // the camera's bounds only when filming the whole composition.
    cameraStyle?.remove();
    const whole = target?.matches('[data-semantic="composition"]') === true;
    if (whole) {
      cameraStyle = document.createElement("style");
      cameraStyle.textContent = '[data-semantic="composition"] > .composition-history{display:none!important}';
      document.head.append(cameraStyle);
    }
    mount(whole ? {...selected, __compositionFrame: true} : raw);
    if (!control || inspection === "camera-invalid") return;
    if (selected.target && !target) {
      if (inspection) return { reason: "camera-target-missing", target: selected.target };
      throw new Error(`Report camera target is missing: ${selected.target}`);
    }
    const id = target ? scope(target) ?? undefined : undefined;
    const scene = raw as { duration: number; starts?: number[]; spoken?: number; beats?: number; beatMoments?: Array<string|null> };
    const starts = scene.starts ?? [];
    const ends = starts.map((_,i)=>starts[i+1] ?? scene.spoken ?? scene.duration);
    const times = new Map<string,number>();
    try {
      for (const anchor of control.anchors(id)) {
        const resolved = bindAnchor(anchor, scene.beatMoments ?? [], starts.length);
        times.set(anchor,Math.max(0,moment(resolved,starts,scene.duration,ends)));
      }
      if (inspection === "bindings") return;
      // Record the bindings chosen by the active controller, including named beat overrides.
      const cues: BoundCue[] = [];
      for (const root of document.querySelectorAll<HTMLElement>('[data-semantic="composition"][data-composition]')) {
        const composition = root.dataset.compositionId;
        if (!composition || (id && id !== composition)) continue;
        for (const node of root.querySelectorAll<HTMLElement>(':scope > [data-semantic="cue"]')) {
          const { at, action, target } = node.dataset;
          const time = at && times.get(at);
          if (typeof time === "number" && action && target) cues.push({ at: time, composition, action, target });
        }
      }
      window.__scBoundCues = cues;
      control.bind(anchor=>{
        const time=times.get(anchor);
        if(time===undefined) throw new Error(`Unbound report composition cue: ${anchor}`);
        return time;
      }, id, whole);
    } catch (error) {
      if (!inspection) throw error;
      return { reason: "report-timing-invalid", detail: (error as Error).message };
    }
  };
}
export const REPORT_COMPOSITION_BRIDGE = `(${installReportComposition.toString()})(${anchorSeconds.toString()},${selectedComposition.toString()},${resolveSpeechAnchor.toString()});`;
