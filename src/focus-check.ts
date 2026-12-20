import { durationFrames, overlapFrames, transitionWindow } from "./assemble.js";
import type { Transition } from "./transition.js";
import { firstFrameAt, tailForTransition } from "./scene-timing.js";
import type { DirectionSample } from "./direction.js";
import { inspectFrame } from "./frame-criteria.js";
import { specOf } from "./source.js";
import { chromium, type Page } from "playwright";
import { motionSampleTimes, mountScenePage, sceneClip, seekScenePage } from "./scene-browser.js";
import { approximateScene, stageFrame, type StageFilm, type StageMaterial } from "./scene-stage.js";
import type { SceneMountIssue } from "./report-composition.js";
import type { RenderOpts, RenderScene } from "./render.js";
import { appliedFocusFailure } from "./frame-observation.js";
import { beatFrameRange, beatSampleFrames, type SpeechTiming } from "./scene-timing.js";

export type FocusCheck = StageFocusInspection & {
  scene: string;
  beat: string;
  status: "resolved" | "failed" | "deferred";
};

export const cameraIssue = (scene: string, target: string) => ({ scene, target, reason: "camera-target-invalid" as const });
export type SceneIssue = ReturnType<typeof cameraIssue> | (SceneMountIssue & { scene: string });
export type MeasuredFocusCheck = FocusCheck & {
  timing: "measured";
  fps: number;
  checkedFrames: number[];
  failedFrame?: number;
};

export async function inspectSceneFocus(page: Page, scene: string, authoredMotion: boolean): Promise<FocusCheck[]> {
  const inspections = await page.evaluate(motion => window.__stage.inspectFocus(motion), authoredMotion);
  return inspections.map(({ deferred, ...row }) => ({
    ...row, scene, beat: "b" + (row.index + 1),
    status: deferred ? "deferred" : row.reason ? "failed" : "resolved",
  }));
}

export function focusFailure(finding: FocusCheck | MeasuredFocusCheck): string {
  const at = "fps" in finding && finding.failedFrame !== undefined
    ? ` on frame ${finding.failedFrame} (${(finding.failedFrame / finding.fps).toFixed(3)}s)` : "";
  return `${finding.scene}/${finding.beat}: ${finding.reason}${at} [${finding.root}] @${finding.hold ? "hold" : "focus"} ${finding.target}${finding.expression ? " :: " + finding.expression : ""}`;
}

export async function preflightScenes(scenes: readonly (StageMaterial & {transition?:Transition;effects?:unknown})[], film: StageFilm & {selection?:EditEdges}, directory: string,
  options: { codeStyle: boolean; inspectTiming?:boolean },
): Promise<{ directions:Record<string,DirectionSample[]>; focus: FocusCheck[]; sceneIssues: SceneIssue[]; failures: string[]; layout: string[] }> {
  const directions: Record<string,DirectionSample[]> = Object.create(null);
  const candidates = scenes.filter(scene => !scene.video);
  const layout: string[] = [], problems: string[] = [];
  const available: Record<string,string[]> = Object.create(null);
  const focus: FocusCheck[] = [];
  const sceneIssues: SceneIssue[] = [];
  if (!candidates.length) return { directions, focus, sceneIssues, layout, failures: [] };
  const browser = await chromium.launch();
  try {
    for (const scene of candidates) {
      const label=scene.beats.length && scene.beats.every(beat=>beat.knownDuration!==undefined)
        ? scene.id+"/measured audio" : scene.id;
      const full=film.scenes as Array<{id:string;transition?:Transition}>;
      const order=full.some(s=>s.id===scene.id)?full:scenes;
      const edges=editEdges(order,scene,film.selection);
      let duration:number;
      let preview:ReturnType<typeof approximateScene>;
      let mounted: Awaited<ReturnType<typeof mountScenePage>>;
      try {
        const tail=tailForTransition(scene.tail??film.tail,edges.outgoing);
        preview=approximateScene({...scene,tail},film,directory,options);
        const fps=stageFrame(film,scene).fps;
        duration=durationFrames(preview.duration,fps)/fps;
        preview.duration=duration;
        mounted = await mountScenePage(browser, preview,
          stageFrame(film, scene), { inspect: "bindings", inspectFocus: true });
      } catch (error) {
        const missing = /sc-stage:(?:primitiveTarget|cameraTarget):([^\n]+)/u.exec((error as Error).message);
        if (!missing) {
          problems.push(label + ": " + (error as Error).message.split("\n")[0]);
          continue;
        }
        sceneIssues.push({ scene: scene.id, target: missing[1]!, reason: "camera-target-missing" });
        continue;
      }
      const { context, page, authoredMotion, issue, invalidTarget } = mounted;
      try {
        if (invalidTarget) sceneIssues.push(cameraIssue(scene.id, invalidTarget));
        if (issue) sceneIssues.push({ scene: scene.id, ...issue });
        if (!issue && !invalidTarget) {
          const targets = await page.evaluate(({ target, camera, cinematic, dynamic }) => {
            const issues: Array<{ target: string; reason: "camera-target-invalid" | "camera-target-missing" }> = [];
            const check = (selector: string, coverAll: boolean) => {
              try {
                const nth = coverAll && /^el(\d+)$/u.exec(selector.trim());
                const found = nth ? document.querySelectorAll(".el")[Number(nth[1]) - 1] : document.querySelector(selector);
                if (!found && (!dynamic || cinematic)) issues.push({ target: selector, reason: "camera-target-missing" });
              } catch { issues.push({ target: selector, reason: "camera-target-invalid" }); }
            };
            if (target) check(target, false);
            for (const selector of camera) {
              // Grouped cinematic camera moves must resolve every named subject, even if one matches.
              for (const part of cinematic ? selector.split(/, (?=\[data-cinematic-target=)/u) : [selector]) check(part, true);
            }
            return issues;
          }, { target: scene.target, dynamic: authoredMotion, cinematic: scene.cinematic !== undefined,
            camera: [...new Set([...(scene.overlay?.camera??[]),...(scene.spotlight??[])].flatMap(cue => cue.target ? [cue.target] : []))] });
          sceneIssues.push(...targets.map(item => ({ ...item, scene: scene.id })));
        }
        const checks = await inspectSceneFocus(page, scene.id, authoredMotion);
        focus.push(...checks);
        if (checks.some(c=>c.status==="failed") || invalidTarget || issue)
          available[scene.id] = await page.evaluate(()=>Array.from(document.querySelectorAll("[data-scene-target],[data-cinematic-target]"))
            .map(el=>el.getAttribute("data-scene-target") ?? el.getAttribute("data-cinematic-target") ?? "")
            .filter(name=>/^[\w.:-]{1,60}$/u.test(name)).slice(0,12));
        if (!issue && !invalidTarget && scene.provider && scene.kind && !checks.some(c=>c.status==="failed")) {
          const spec = specOf({provider:scene.provider,kind:scene.kind},film.providers ?? {});
          const frame = stageFrame(film,scene);
          const rows = await sampleDirection(page,duration,frame.fps,edges,preview.starts);
          if(rows.length) directions[scene.id]=rows;
          if (options.inspectTiming && checks.length) {
            const timed = await inspectMeasuredFocus(preview, frame, preview, checks, page);
            for (const row of timed) if (row.status==="failed") problems.push("estimated: " + focusFailure(row));
          }
          await seekScenePage(page,duration*0.9);
          const row = await inspectFrame(page,stageFrame(film,scene),spec,scene,true);
          if (scene.mustRead && (!row.mustRead?.found || !row.mustRead.inFrame ||
              row.mustRead.size! < (spec.check?.mustReadSize ?? 0)))
            problems.push(scene.id + ": mustRead target is missing, clipped or too small. Check the selector, framing and text size.");
          else if (!row.ok) layout.push(scene.id + ": " + row.reasons.join(", "));
        }
      } catch (error) {
        problems.push(label + ": " + (error as Error).message.split("\n")[0]);
      } finally {
        await context.close();
      }
    }
    return {
      directions, focus, sceneIssues, layout,
      failures: [...problems,...sceneIssues.map(issue => `${issue.scene}: ${issue.reason} [${"target" in issue ? issue.target : issue.detail}]`),
        ...focus.filter(row => row.status === "failed").map(row => focusFailure({...row,expression:undefined}) +
          (available[row.scene]?.length ? " Available: " + available[row.scene]!.join(", ") : ""))],
    };
  } finally {
    await browser.close();
  }
}

export interface EditEdges {
  incoming?:Transition;
  outgoing?:Transition;
  fade?:{in?:number;out?:number};
}

export function editEdges(scenes:readonly {id:string;transition?:Transition}[],scene:{id:string;transition?:Transition;effects?:unknown},
  selection?:Pick<EditEdges,"incoming"|"outgoing">):EditEdges {
  const index=scenes.findIndex(s=>s.id===scene.id);
  if(index<0)throw new Error("Missing scene in edit");
  return {incoming:index===0?selection?.incoming:scene.transition,
    outgoing:index+1===scenes.length?selection?.outgoing:scenes[index+1]?.transition,
    fade:(scene.effects as EditEdges|undefined)?.fade};
}

/** Only whole frames outside the edit, after the camera settles, count towards reading. */
export function checkReading(sample:DirectionSample,duration:number,fps:number,edges:EditEdges){
  if(!sample.reading)return;
  const {incoming,outgoing,fade}=edges;
  const lead=incoming?transitionWindow(incoming,fps,0).end:fade?.in??.35;
  const frames=durationFrames(duration,fps);
  const exit=outgoing?transitionWindow(outgoing,fps,(frames-overlapFrames(outgoing,fps))/fps).at:duration-(fade?.out??.35);
  const {from,to,seconds}=sample.reading;
  const first=firstFrameAt(Math.max(lead,from),fps);
  const last=firstFrameAt(Math.min(to,exit),fps);
  const available=Math.max(0,last-first)/fps;
  if(available+1e-8<seconds)
    throw new Error(sample.id+": reading needs "+seconds+"s, "+available+"s available outside fades and transitions");
}

/** Sample actual displayed frame times on both sides of each authored boundary. */
export async function sampleDirection(page:Page,duration:number,fps:number,edges:EditEdges={},beats:readonly number[]=[]) {
  if(!await page.evaluate(()=>document.documentElement.hasAttribute("data-sc-page"))) return [];
  await seekScenePage(page,0);
  const starts = await page.evaluate(()=>window.__scDirection?.starts);
  if (!starts) return [];
  const samples: DirectionSample[]=[];
  for(const [i,start] of starts.entries()){
    const end=starts[i+1]??duration;
    const first=firstFrameAt(start,fps),last=firstFrameAt(end,fps)-1;
    if(last<first) throw new Error("Phase shorter than a frame");
    const frames = new Set([first,Math.floor((first+last)/2),last]);
    for (const beat of beats) {
      const frame=firstFrameAt(beat,fps);
      if(frame>first && frame<last)frames.add(frame);
    }
    for(const frame of [...frames].sort((a,b)=>a-b)){
      await seekScenePage(page,frame/fps);
      const sample=await page.evaluate(()=>window.__scDirection?.last);
      if(!sample||sample.time<start||sample.time>=end)throw new Error("Missing phase observation");
      checkReading(sample,duration,fps,edges);
      samples.push(sample);
    }
  }
  return samples;
}

export async function measuredDirection(scene:RenderScene,frame:RenderOpts,edges:EditEdges={fade:(scene.effects as EditEdges|undefined)?.fade}) {
  const browser=await chromium.launch();
  try {
    const {page}=await mountScenePage(browser,scene,frame);
    const rows=await sampleDirection(page,scene.duration,frame.fps,edges,Array.isArray(scene.starts)?scene.starts:[]);
    if(!rows.length)throw new Error("Directed scene lost its phases");
    return rows;
  } finally {await browser.close();}
}

/** Replay the capture clock up to the requested witnesses without taking screenshots. */
export async function inspectMeasuredFocus(scene: RenderScene, frame: RenderOpts, timeline: SpeechTiming,
  cues: FocusCheck[], mounted?:Page,
): Promise<MeasuredFocusCheck[]> {
  const requests = new Map<number, MeasuredFocusCheck[]>();
  const results: MeasuredFocusCheck[] = [];
  const durationFrames = scene.__frames ?? Math.ceil(scene.duration * frame.fps);
  for (const { reason: _earlyReason, ...cue } of cues) {
    const row: MeasuredFocusCheck = { ...cue, status: "resolved", timing: "measured", fps: frame.fps, checkedFrames: [] };
    results.push(row);
    const start = timeline.starts[cue.index]!, end = timeline.ends[cue.index]!;
    const range = beatFrameRange(start, end, durationFrames, frame.fps);
    if (!range || (cue.hold && range.first === range.last)) {
      row.status = "failed";
      row.reason = "insufficient-samples";
      continue;
    }
    if (cue.minSeconds && Math.min(end - start, (range.last - range.first + 1) / frame.fps) + 1e-8 < cue.minSeconds) {
      row.status = "failed";
      row.reason = "hold-too-short (requires " + cue.minSeconds + "s)";
      continue;
    }
    const samples = new Set([range.first, ...beatSampleFrames(start, end, durationFrames, frame.fps)]);
    if (cue.hold) samples.add(range.last);
    for (const sample of samples) {
      const entries = requests.get(sample);
      if (entries) entries.push(row);
      else requests.set(sample, [row]);
    }
  }
  if (!requests.size) return results;
  const browser = mounted ? undefined : await chromium.launch();
  try {
    const page = mounted ?? (await mountScenePage(browser!, scene, frame)).page;
    const last = Math.max(...requests.keys());
    for (let index = 0; index <= last; index++) {
      const t = index / frame.fps;
      await seekScenePage(page, frame.freeze ?? t);
      const checks = requests.get(index)?.filter(row => row.status !== "failed");
      if (checks?.length) {
        const clip = await sceneClip(page, frame);
        const state = await page.evaluate(bounds => window.__stage.observeFocus(bounds), clip);
        for (const row of checks) {
          row.checkedFrames.push(index);
          const reason = appliedFocusFailure(row, state);
          if (reason) {
            row.status = "failed";
            row.reason = reason;
            row.failedFrame = index;
          }
        }
        if (results.every(row => row.status === "failed")) break;
      }
      if (index < last) {
        for (const subframe of await motionSampleTimes(page, scene, frame, t)) await seekScenePage(page, subframe);
      }
    }
    return results;
  } finally {
    await browser?.close();
  }
}
