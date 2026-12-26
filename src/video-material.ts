import { execFile, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { DEVICE_CSS, deviceMarkup, deviceProjection, deviceScene, type Device } from "./device.js";
import { clipToFrame, type Fit } from "./fit.js";
import { trimMarks, type TakeMarks, type Trim } from "./marks.js";
import { msg } from "./msg.js";
import type { SceneOverlay } from "./overlay.js";
import type { RenderOpts, RenderScene } from "./render.js";
import { filmTimeOf, isHold, speedFilter, stepEnd, stepStart, type SpeedStep } from "./speed.js";

const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static") as string;
const ffprobe = require("@ffprobe-installer/ffprobe").path as string;
const run = promisify(execFile);

function mediaTiming(file: string) {
  const probe = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries",
    "format=duration,start_time:stream=avg_frame_rate,r_frame_rate", "-of", "json", file], { encoding: "utf8" }));
  const stream = probe.streams?.[0];
  const [n, d] = String(stream?.avg_frame_rate).split("/").map(Number);
  // У переменной частоты среднее не задаёт сетку кадров. Тогда берём частоту фильма.
  const fps = n && d && stream.avg_frame_rate === stream.r_frame_rate ? n / d : undefined;
  return { duration: Number(probe.format.duration), start: Number(probe.format.start_time ?? 0), fps };
}

export function mediaDuration(file: string): number {
  return mediaTiming(file).duration;
}

/** An accurate input seek returns the first picture at or after the requested
 * time. The last output tick can be later than every source picture. Read
 * presentation timestamps near the cut, including packets reordered past it. */
export function lastVideoFrame(file: string, until?: number): number {
  const { duration, start } = mediaTiming(file);
  const end = start + Math.min(until ?? duration, duration);
  const interval = Math.max(start, end - 0.001) + "%" + (end + 1);
  const times = execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0",
    "-read_intervals", interval, "-show_entries", "packet=pts_time", "-of", "csv=p=0", file], { encoding: "utf8" });
  let last = -Infinity;
  for (const line of times.split("\n")) {
    const pts = parseFloat(line);
    if (pts < end - 0.0000005 && pts > last) last = pts;
  }
  if (!Number.isFinite(last)) throw new Error("No video frame before " + (end - start) + "s in " + file);
  return Math.max(0, Number((last - start).toFixed(6)));
}

function clipKey(settings: object, file: string): string {
  const page = createHash("md5").update(readFileSync(file)).digest("hex");
  return createHash("md5").update(JSON.stringify({ ...settings, page })).digest("hex");
}

function cachedClip(out: string, args: string[]): string {
  if (!existsSync(out)) {
    mkdirSync(dirname(out), { recursive: true });
    const partial = `${out}.${randomUUID()}.part.mp4`;
    try {
      execFileSync(ffmpeg, ["-nostdin", "-y", "-loglevel", "error", ...args, partial]);
      renameSync(partial, out);
    } finally {
      rmSync(partial, { force: true });
    }
  }
  return out;
}

/** Resolve the scene clip before interpreting times in its trimmed, retimed material. */
export function prepareClip(file: string, scene: { id: string; trim?: Trim; speed?: SpeedStep[] },
  cache: string, fps: number): string {
  const { trim, speed } = scene;
  if (!trim && !speed?.length) return file;
  if (!existsSync(file)) throw new Error(msg("build.noPage", { path: file }));
  let clip = file;
  if (trim) {
    const whole = mediaDuration(file);
    if (trim.from >= whole) throw new Error(msg("build.trimPast", { id: scene.id, from: trim.from, whole: whole.toFixed(2) }));
    const to = Math.min(trim.to ?? whole, whole);
    const key = clipKey({ from: trim.from, to }, file);
    clip = cachedClip(join(cache, `trim-${key}.mp4`),
      ["-ss", String(trim.from), "-i", file, "-t", (to - trim.from).toFixed(3),
        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p"]);
  }
  if (!speed?.length) return clip;
  let filter: string | null;
  try {
    const timing = mediaTiming(clip);
    filter = speedFilter(speed, timing.duration, fps, timing.fps);
  } catch (e) {
    const hint = trim ? msg("build.speedHint", { from: trim.from }) : "";
    throw new Error(msg("build.sceneError", { id: scene.id, why: `${(e as Error).message}${hint}` }));
  }
  if (!filter) return clip;
  const key = clipKey({ filter }, clip);
  return cachedClip(join(cache, `speed-${key}.mp4`),
    ["-i", clip, "-filter_complex", filter, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18"]);
}

function videoSize(file: string) {
  const size = execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
    "-of", "csv=p=0:s=x", file], { encoding: "utf8" }).trim();
  const [width, height] = size.split("x").map(Number);
  return { width, height };
}

/** Fractional locator coordinates describe a viewport. Padded recordings need
 * an explicit placement that capture metadata does not supply. */
export function recordingSize(file:string, viewport?: {width:number;height:number}) {
  const size=videoSize(file);
  if (viewport && (!(viewport.width>0 && viewport.height>0)
    || size.width * viewport.height !== size.height * viewport.width)) {
    throw new Error(`Recorded viewport and video aspect ratios differ: ${file}`);
  }
  return size;
}

/** Explicit recording marks take precedence over names from the capture sidecar. */
export function clipMarks(capture: TakeMarks | undefined, extra?: Record<string, number>): TakeMarks | undefined {
  if (!extra) return capture;
  return { trimmed: 0, clicks: [], ...capture, marks: { ...capture?.marks, ...extra } };
}

/** Time marks and an explicit numeric camera do not require pointer geometry. */
export function needsTakeGeometry(autoZoom: unknown, overlay?:SceneOverlay): boolean {
  return Boolean(autoZoom || overlay?.camera?.some(c=>c.follow));
}

/** Place recorded interactions in the unzoomed frame at their actual playback times.
 * The original marks remain in take seconds for resolving @references. */
export function cameraTake(file: string, capture: TakeMarks | undefined,
  scene: { trim?: Trim; speed?: SpeedStep[]; fit?: Fit; device?: Device }, frame: { width: number; height: number }) {
  const take = trimMarks(capture, scene.trim);
  if (!take) return undefined;
  const steps = scene.speed ?? [];
  const at = (t: number) => filmTimeOf(steps, t);
  const recorded = take.clicks.length || take.actions?.length || take.path?.length ? recordingSize(file,take.size) : frame;
  // Cues are built in clip fractions, and then moved by deviceScene. The path
  // goes directly to the camera and must already be in frame fractions.
  const size = scene.device ? frame : recorded;
  const device = scene.device && deviceProjection(scene.device,recorded.width/recorded.height,frame.width,frame.height);
  const pointInFrame = (point: { t: number; x: number; y: number }) => {
    const [x, y] = clipToFrame([point.x, point.y, 0, 0], size, frame, scene.fit);
    return {t:at(point.t),x,y};
  };
  const clamp=(n:number)=>Math.round(Math.max(0,Math.min(1,n))*10000)/10000;
  const project = (point: { t: number; x: number; y: number }) => {
    const {t,x,y}=pointInFrame(point);
    return {t,x:clamp(x),y:clamp(y)};
  };
  // Insert the cursor position at a change of rate, and again at the end of a hold.
  // Otherwise linear interpolation moves the cursor while the source image is frozen.
  const path = take.path?.map(project);
  if (path?.length && steps.length) {
    for (const second of new Set(steps.flatMap(step => [stepStart(step), stepEnd(step)]))) {
      const sample = trimMarks(take, { from: second, to: second })?.path?.[0];
      if (!sample) continue;
      const point = project({ ...sample, t: second });
      path.push(point);
      const hold = steps.reduce((sum, step) => sum + (isHold(step) && step.at === second ? step.hold : 0), 0);
      if (hold) path.push({ ...point, t: point.t + hold });
    }
    path.sort((a, b) => a.t - b.t);
  }
  if(device && path) for(const p of path) {
    [p.x,p.y]=device.map([p.x,p.y,0,0]);
  }
  return { ...take, clicks: take.clicks.filter(point=>{
      const {x,y}=pointInFrame(point);
      return [point.x,point.y,x,y].every(n=>n>=0&&n<=1);
    }).map(project), path,
    actions: take.actions?.flatMap(action => {
      const rect=action.rect && clipToFrame(action.rect, size, frame, scene.fit);
      if (rect && !(rect[2]>0 && rect[3]>0)) return [];
      return [{...action, t:at(action.t), end:at(action.end), ...(rect ? {rect} : {})}];
    }) };
}

export function clipDevice(file: string, device: Device | undefined, frame: { width: number; height: number },
  overlay?: SceneOverlay) {
  if (!device) return undefined;
  const { width, height } = videoSize(file);
  return deviceScene(device, width && height ? width / height : undefined, frame.width, frame.height, overlay);
}

/** Mount a stopped clip as a page so the browser uses the same camera and geometry as other pages. */
export async function frozenPage(scene: RenderScene, clip: string, at: number,
  files: { still: string; html: string }, frame: RenderOpts,
  fit: Fit | undefined, device: ReturnType<typeof clipDevice>, last = lastVideoFrame(clip)): Promise<RenderScene> {
  const scale = frame.crop ? ["-vf", `scale=-2:${Math.round(frame.height * frame.scale)}:flags=lanczos`] : [];
  await run(ffmpeg, ["-nostdin", "-y", "-loglevel", "error", "-ss", String(Math.min(at, last)), "-i", clip, "-frames:v", "1",
    ...scale, files.still], { maxBuffer: 64 * 1024 * 1024 });
  const image = readFileSync(files.still).toString("base64");
  const img = `<img src="data:image/png;base64,${image}">`;
  const base = "html,body{margin:0;width:100%;height:100%;overflow:hidden";
  const css = device
    ? `${DEVICE_CSS}${base};background:var(--bg)}.dv img{display:block;width:100%;height:100%;object-fit:cover}`
    : `${base};background:var(--sc-letterbox)}img{display:block;width:100%;height:100%;object-fit:${fit?.mode ?? "contain"};`
      + `object-position:${((fit?.x ?? 0.5) * 100).toFixed(1)}% ${((fit?.y ?? 0.5) * 100).toFixed(1)}%}`;
  const body = device ? deviceMarkup(device.layout, { surround: frame, inner: `<div class="dv-scr">${img}</div>` }) : img;
  writeFileSync(files.html, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`);
  return { ...scene, page: files.html, offline: true,
    ...(device ? { overlay: device.overlay } : {}),
    ...(frame.crop ? { __noZoom: true, __layerPart: "scene",
      ...(process.env.AGENTIC_SCREENCAST_BARE === "1" ? { __bareLayer: true } : {}) } : {}),
  };
}
