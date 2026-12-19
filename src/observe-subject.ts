import type { Page } from "playwright";
import { projectRect, type PageRect } from "./page.js";

type SampleStatus = "unsupported" | "ready" | "ambiguous" | "missing" | "hidden" | "invalid" | "failed" | "timeout" | "stale";
type Sample = {status: SampleStatus} | {status:"box"; rect:PageRect; viewport:PageRect; frame:PageRect};
type Moment = {name:string; start:number; end:number};
export interface IslandBridge {
  sample(figure: HTMLElement, request:{t:number; target?:string; moments?:Moment[]}): Promise<Sample>;
}
export type SubjectRequest = ({composition:string} | {island:string}) & {
  target:string; t:number; moments?:Moment[]; crop?:PageRect; output?:PageRect;
};
export type SubjectObservation =
  | {status:"measured-dom" | "reported-geometry"; rect:PageRect}
  | {status:SampleStatus | "outside"};

/** Runs in the page for both capture and explicit observations. Only sample a model in the shot. */
export async function inspectScene(r: SubjectRequest | {seek:true; t:number; target?:string}) {
    if ("seek" in r) await window.__clock.seek(r.t);
    const scene = window.__stage?.scene;
    const scope = scene?.__compositionFrame && scene.target ? document.querySelector(scene.target) : document;
    const viewport = {x:0, y:0, width:innerWidth, height:innerHeight};
    const width = scene?.__cropWidth ?? innerWidth;
    const left = width < innerWidth ? Math.max(0, Math.min(innerWidth - width, window.__stage.focusX() - width / 2)) : 0;
    const crop = "crop" in r ? r.crop : undefined;
    function visibility(node: HTMLElement) {
      if (!node.checkVisibility({opacityProperty:true, visibilityProperty:true})) return "hidden";
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return "hidden";
      let x = Math.max(left, rect.left, crop?.x ?? 0), y = Math.max(0, rect.top, crop?.y ?? 0);
      let right = Math.min(left + width, rect.right, crop ? crop.x + crop.width : innerWidth);
      let bottom = Math.min(innerHeight, rect.bottom, crop ? crop.y + crop.height : innerHeight);
      if (x >= right || y >= bottom) return "outside";
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        if (css.overflowX === "visible" && css.overflowY === "visible") continue;
        const bounds = parent.getBoundingClientRect();
        if (css.overflowX !== "visible") {
          x = Math.max(x, bounds.left);
          right = Math.min(right, bounds.right);
        }
        if (css.overflowY !== "visible") {
          y = Math.max(y, bounds.top);
          bottom = Math.min(bottom, bounds.bottom);
        }
        if (x >= right || y >= bottom) return "hidden";
      }
      return {x, y, width:right-x, height:bottom-y};
    }
    const bridge = window.__reportIslands;
    if ("seek" in r) {
      if (bridge) {
        const moments = window.__stage.moments();
        const figures = scope?.querySelectorAll<HTMLElement>("figure[data-island-document],figure[data-island-state]") ?? [];
        await Promise.all(Array.from(figures, async figure => {
          if (typeof visibility(figure) === "string") return;
          const result = await bridge.sample(figure, {t:r.t, moments});
          if (result.status !== "ready" && result.status !== "unsupported")
            throw new Error(`Island ${figure.dataset.islandName} at ${r.t}s: ${result.status}`);
        }));
      }
      // Wait for paused local sources before sampling geometry or exporting the frame.
      const takes=[...document.querySelectorAll<HTMLVideoElement>("video[data-sc-take]")];
      await Promise.all(takes.map(async video=>{
        const target=Number(video.dataset.scTake);
        if(!video.dataset.scTake?.trim()||!Number.isFinite(target)||target<0)
          throw new Error("Invalid take time");
        video.pause();
        const deadline=AbortSignal.timeout(10000);
        const waitFor=(event:string)=>new Promise<void>((ok,fail)=>{
          const clear=()=>{
            video.removeEventListener(event,onReady);
            video.removeEventListener("error",onFail);
            deadline.removeEventListener("abort",onFail);
          };
          const onReady=()=>{clear();ok();};
          const onFail=()=>{clear();fail(new Error("Take unavailable at "+target));};
          video.addEventListener(event,onReady);
          video.addEventListener("error",onFail);
          deadline.addEventListener("abort",onFail);
          if(video.error||deadline.aborted)onFail();
        });
        if(video.readyState<1)await waitFor("loadedmetadata");
        if(!Number.isFinite(video.duration)||target>=video.duration)throw new Error("Take outside recorded interval");
        if(Math.abs(video.currentTime-target)>.00001)video.currentTime=target;
        if(video.seeking)await waitFor("seeked");
        if(video.readyState<2)await waitFor("loadeddata");
        if(video.seeking||video.readyState<2||Math.abs(video.currentTime-target)>.001||!video.paused)
          throw new Error("Stale take at "+target);
      }));
      const direction = window.__scDirection;
      if (direction) direction.last = direction.observe(r.t,{x:left,y:0,width,height:innerHeight});
      return {status:"seek", seen:!r.target || window.__stage.shown(r.target), managed:!!bridge} as const;
    }
    if (!r.target || !Number.isFinite(r.t) || r.t<0) return {status:'invalid'} as const;
    const stale=()=>window.__stage?.scene && Math.abs(window.__clock.now()-r.t*1000)>.001;
    if (stale()) return {status:"stale"} as const;
    const matches = "island" in r
      ? Array.from(document.querySelectorAll<HTMLElement>("figure[data-island-name]")).filter(n=>n.dataset.islandName===r.island)
      : Array.from(document.querySelectorAll<HTMLElement>("[data-composition-id]")).filter(n=>n.dataset.compositionId===r.composition);
    const roots=matches.filter(node=>scope?.contains(node));
    if (roots.length !== 1) return {status:roots.length ? "ambiguous" : matches.length ? "outside" : "missing"} as const;
    const root=roots[0]!;
    if ("island" in r) {
      const clip = visibility(root);
      if (typeof clip === "string") return {status:clip} as const;
      if (!window.__reportIslands) return {status:"unsupported"} as const;
      const sample = await window.__reportIslands.sample(root,{t:r.t,target:r.target,moments:r.moments ?? window.__stage?.moments?.()});
      if(stale() || !root.isConnected || !scope?.contains(root)) return {status:"stale"} as const;
      return {status:"sample",sample,viewport,clip} as const;
    }
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-scene-target]")).filter(n=>n.dataset.sceneTarget===r.target);
    if (nodes.length !== 1) return {status:nodes.length ? "ambiguous" : "missing"} as const;
    const node=nodes[0]!;
    const rect = visibility(node);
    if (typeof rect === "string") return {status:rect} as const;
    return {status:"dom",rect,viewport} as const;
}

/** Read the page at its current clock position. An island acknowledges its own state separately. */
export async function observeSubject(page:Page, request:SubjectRequest):Promise<SubjectObservation> {
  const view = await page.evaluate(inspectScene, request);
  if (view.status === "seek") throw new Error("Unexpected seek during observation");
  if (view.status!=="dom" && view.status!=="sample") return {status:view.status};
  let box: PageRect | null;
  if (view.status==="sample") {
    const sample=view.sample;
    if (sample.status!=="box") return {status:sample.status};
    box=projectRect(sample.rect,sample.viewport,sample.frame);
    if (box) box = projectRect(box,view.clip,view.clip);
  } else box=view.rect;
  const crop=request.crop ?? view.viewport;
  const visible=box && projectRect(box,view.viewport,view.viewport);
  const rect=visible && projectRect(visible,crop,request.output ?? { ...crop,x:0,y:0 });
  if (!rect) return {status:"outside"};
  return {status:view.status==="dom" ? "measured-dom" : "reported-geometry", rect};
}
