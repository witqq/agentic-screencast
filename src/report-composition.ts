/** Bind Report's directed objects to the existing Screencast speech clock. */
import { anchorSeconds } from "./spotlight.js";
type Moments = typeof anchorSeconds;
interface CompositionControl { anchors(id?: string): string[]; bind(resolve: (anchor: string) => number, id?: string): void }
export function selectedComposition(selector: string): string | undefined {
  return document.querySelector(selector)?.closest('[data-semantic="composition"]')?.getAttribute("data-composition-id") ?? undefined;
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
  const host = window as unknown as { __stage: { mount(scene: unknown): void }; __reportComposition?: CompositionControl };
  const mount = host.__stage.mount;
  host.__stage.mount = (raw: unknown): void => {
    const control = host.__reportComposition;
    const selected = raw as {target?: string};
    const target = control && selected.target ? document.querySelector(selected.target) : null;
    const id = selected.target && control ? scope(selected.target) : undefined;
    mount(target?.matches('[data-semantic="composition"]') ? {...selected, __compositionFrame: true} : raw);
    if (control === undefined) return;
    const scene = raw as { duration: number; starts?: number[]; spoken?: number; beats?: number; beatMoments?: Array<string|null> };
    const starts = scene.starts ?? [];
    const ends = starts.map((_,i)=>starts[i+1] ?? scene.spoken ?? scene.duration);
    const times = new Map<string,number>();
    for (const anchor of control.anchors(id)) {
      const resolved = bindAnchor(anchor, scene.beatMoments ?? [], starts.length);
      times.set(anchor,Math.max(0,moment(resolved,starts,scene.duration,ends)));
    }
    control.bind(anchor=>{
      const time=times.get(anchor);
      if(time===undefined) throw new Error(`Unbound report composition cue: ${anchor}`);
      return time;
    }, id);
  };
}
export const REPORT_COMPOSITION_BRIDGE = `(${installReportComposition.toString()})(${anchorSeconds.toString()},${selectedComposition.toString()},${resolveSpeechAnchor.toString()});`;
