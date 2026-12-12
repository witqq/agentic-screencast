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

export async function preflightScenes(scenes: readonly StageMaterial[], film: StageFilm, directory: string,
  options: { codeStyle: boolean },
): Promise<{ focus: FocusCheck[]; sceneIssues: SceneIssue[]; failures: string[] }> {
  const pages = scenes.filter(scene => !scene.video);
  const candidates = pages.filter(scene => scene.provider === "report" || scene.beats.some(beat => beat.focus)
    || (scene.target && scene.target !== "body") || scene.overlay?.camera?.some(cue => cue.target)
    || scene.cinematic !== undefined);
  const focus: FocusCheck[] = [];
  const sceneIssues: SceneIssue[] = [];
  if (!candidates.length) return { focus, sceneIssues, failures: [] };
  const browser = await chromium.launch();
  try {
    for (const scene of candidates) {
      let mounted: Awaited<ReturnType<typeof mountScenePage>>;
      try {
        mounted = await mountScenePage(browser, approximateScene(scene, film, directory, { ...options, bindingsOnly: true }),
          stageFrame(film, scene), { inspect: "bindings", inspectFocus: true });
      } catch (error) {
        const missing = /sc-stage:(?:primitiveTarget|cameraTarget):([^\n]+)/u.exec((error as Error).message);
        if (!missing) throw error;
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
            camera: [...new Set(scene.overlay?.camera?.flatMap(cue => cue.target ? [cue.target] : []) ?? [])] });
          sceneIssues.push(...targets.map(item => ({ ...item, scene: scene.id })));
        }
        focus.push(...await inspectSceneFocus(page, scene.id, authoredMotion));
      } finally {
        await context.close();
      }
    }
    return {
      focus, sceneIssues,
      failures: [...sceneIssues.map(issue => `${issue.scene}: ${issue.reason} [${"target" in issue ? issue.target : issue.detail}]`),
        ...focus.filter(row => row.status === "failed").map(focusFailure)],
    };
  } finally {
    await browser.close();
  }
}

/** Replay the capture clock up to the requested witnesses without taking screenshots. */
export async function inspectMeasuredFocus(scene: RenderScene, frame: RenderOpts, timeline: SpeechTiming,
  cues: FocusCheck[],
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
  const browser = await chromium.launch();
  try {
    const { page } = await mountScenePage(browser, scene, frame);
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
    await browser.close();
  }
}
