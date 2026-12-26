import { readFileSync, writeFileSync, existsSync, lstatSync } from "node:fs";
import { resolve, basename, dirname } from "node:path";
import { createHash } from "node:crypto";
import type { Browser } from "playwright";
import type { SampleObject } from "./scene-browser.js";
import type { Pitch } from "./source.js";
import type { Safe } from "./format.js";
import type { planStrip, StripCue, StripOptions } from "./strip.js";
import { stageFrame } from "./scene-stage.js";
import { layerSafe } from "./part-label.js";
import { resolveTheme } from "./theme.js";
import { fontFaceCss } from "./fonts.js";
import { stageFrames, type FrameMove } from "./frame-output.js";
import { alignSample, cueChanges, type FrameStrip } from "./strip-address.js";

type Plan = ReturnType<typeof planStrip>;
export interface StripFrame {
  scene: string;
  frame: number;
  at: number;
  time: number;
  source?: number;
  file: string;
  cached: boolean;
  objects: SampleObject[];
}

interface Snapshot extends StripFrame {
  digest: string;
  active: StripCue[];
  warnings: string[];
  previous?: { file: string; digest: string; changed: boolean; time: number; error?: number } | null;
  unmatched?: string;
}

const contract = "frame-strip/1";
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const manifest = (out: string) => out.replace(/\.png$/i, ".json");

/** Prepare every file privately. Refuse unrelated destinations and publish the manifest last. */
export function stripOutput(out: string, staged: ReturnType<typeof stageFrames>, compare?: string) {
  const read = (file:string) => {
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (data.contract !== contract || !Array.isArray(data.frames))
      throw new Error("Expected a frames --strip manifest: " + file);
    return data as FrameStrip & { artifacts: Record<string,string> };
  };
  const target = manifest(out);
  const dest = out.slice(0,-4) + "-frames";
  if (!lstatSync(dest).isDirectory()) throw new Error("Expected an output directory without a symlink: " + dest);
  const owned = existsSync(target) ? read(target).artifacts ?? {} : {};
  const previous = compare ? read(compare) : undefined;
  if (compare && resolve(compare) === target) throw new Error("Choose a different --out to keep the comparison frames.");
  const { temp, frameDir } = staged;
  return {
    previous, frameDir, temp,
    publish(frames: Snapshot[], sheets: string[], report: object) {
      const artifacts: Record<string,string> = {};
      const moves: FrameMove[] = [];
      const replace = (path: string, source?: string) => {
        const stat = lstatSync(path, {throwIfNoEntry:false});
        if (stat && !(stat.isFile() && (path === target || owned[path] === digest(readFileSync(path))))) {
          if (!source) return; // A previous frame that the author changed is now theirs.
          throw new Error("Choose a different --out to keep existing material: " + path);
        }
        if (stat || source) moves.push({ source, target: path });
      };
      for (const f of frames) {
        const source = f.file;
        f.file = resolve(dest, basename(source));
        artifacts[f.file] = f.digest;
        replace(f.file, source);
      }
      sheets.forEach((sheet,i) => {
        const path = sheets[i] = i ? resolve(dest, basename(sheet)) : out;
        artifacts[path] = digest(readFileSync(temp(sheet)));
        replace(path, temp(sheet));
      });
      // Retire only proven outputs inside the frame directory when a window shrinks.
      for (const old of Object.keys(owned))
        if (!artifacts[old] && dirname(old) === dest && old.endsWith(".png")) replace(old);
      const json = JSON.stringify({ ...report, artifacts }, null, 1);
      writeFileSync(temp(target), json + "\n", { mode: 0o600 });
      replace(target, temp(target));
      staged.publish(moves);
      console.log(json);
    },
  };
}

/** Rectangles can reveal risks at sampled times. They cannot establish occlusion or intent. */
function risks(objects: SampleObject[], width: number, height: number, safe?: Safe) {
  const warnings: string[] = [];
  for (const [i, a] of objects.entries()) {
    const right = a.x + a.width, bottom = a.y + a.height;
    if (a.x < 0 || a.y < 0 || right > width || bottom > height) warnings.push("crop: " + a.id);
    else if (safe && (a.x < safe.left || a.y < safe.top || right > width - safe.right || bottom > height - safe.bottom))
      warnings.push("safe zone: " + a.id);
    for (const b of objects.slice(i + 1)) {
      if (a.id === b.id) warnings.push("duplicate: " + a.id);
      else if (Math.min(right, b.x + b.width, width) > Math.max(a.x, b.x, 0)
        && Math.min(bottom, b.y + b.height, height) > Math.max(a.y, b.y, 0))
        warnings.push("overlap: " + a.id + " / " + b.id);
    }
  }
  return warnings;
}

function onFrame(cue: StripCue, frame: StripFrame, fps: number) {
  if (cue.scene && cue.scene !== frame.scene && !["sound", "music"].includes(cue.kind)) return false;
  const dt = frame.time - cue.start;
  return dt >= -1e-9 && (cue.end === cue.start ? dt < 1 / fps - 1e-9 : frame.time < cue.end - 1e-9);
}

export async function publishStrip(browser: Browser, pitch: Pitch, plan: Plan, samples: StripFrame[], options: StripOptions,
  out: string, output: ReturnType<typeof stripOutput>, only?: string) {
  const { width, height, fps } = stageFrame(pitch);
  const safe = layerSafe(pitch, { width, height });
  const frames = samples.sort((a,b) => a.time - b.time).map((frame): Snapshot => {
    const active = plan.cues.filter(cue => onFrame(cue, frame, fps));
    const warnings = risks(frame.objects, width, height, safe);
    const captions = frame.objects.filter(o => o.kind === "caption");
    const style = (pitch.scenes.find(s => s.id === frame.scene)?.captions ?? pitch.captions)?.style;
    const words = (s: string) => s.trim().replace(/\s+/gu, " ");
    if (style !== "none") for (const cue of active.filter(c => c.kind === "caption")) {
      const scheduled = words(cue.text!);
      if (!captions.some(o => scheduled.includes(words(o.text!)) || words(o.text!).includes(scheduled)))
        warnings.push("caption not observed: " + cue.id);
    }
    const png = digest(readFileSync(frame.file));
    return { ...frame, digest: png, active, warnings };
  });
  const earlier = output.previous;
  if (earlier && options.compare) {
    const current: FrameStrip = {contract, fps, cues:plan.cues, frames};
    const folder = resolve(options.compare.replace(/\.json$/i, "") + "-frames");
    for (const frame of frames) {
      const match = options.align && alignSample(current,earlier,frame);
      const before = match ? match.status === "matched" ? match.frame : undefined :
        earlier.frames.find(row => row.scene === frame.scene && Math.abs(row.at-frame.at)<1e-8);
      if (!before) {
        frame.previous = null;
        frame.unmatched = match && match.status !== "matched" ? match.reason : "No matching time";
        continue;
      }
      const file = resolve(folder, basename(before.file));
      if (!lstatSync(folder).isDirectory() || !lstatSync(file).isFile() || !file.endsWith(".png"))
        throw new Error("Keep the original strip and its sibling frame directory together.");
      frame.previous = {file, digest:before.digest, time:before.time, changed:frame.digest!==before.digest,
        ...(match?.status==="matched" && {error:match.error})};
    }
  }
  const unsampled = plan.cues.filter(c => c.start < plan.to && (c.end > plan.from || c.start >= plan.from)
    && !frames.some(f => onFrame(c, f, fps)));
  const sheets: string[] = [];
  const estimated = plan.cues.some(c => c.timing === "estimated");
  const timebase = only ? "scene" : "film";
  const inspect = options.inspect;
  const page = await browser.newPage({ viewport: { width: 1560, height: 100 } });
  const theme = pitch.theme ?? resolveTheme(undefined);
  await page.addStyleTag({ content: fontFaceCss(theme) });
  await page.evaluate(async theme => {
    for (const [name, value] of Object.entries(theme)) document.documentElement.style.setProperty(name, value);
    document.body.style.cssText = "margin:0;background:var(--bg);color:var(--ink);font:15px/1.4 var(--sans);padding:var(--space-l)";
    await document.fonts.load("bold 24px " + theme["--sans"], "Aa Жж 0");
  }, theme);
  const read = (s: { file: string; digest: string }) => {
    const bytes = readFileSync(s.file);
    if (digest(bytes) !== s.digest || !bytes.subarray(1, 4).equals(Buffer.from("PNG")))
      throw new Error("Changed or invalid strip image: " + s.file);
    return "data:image/png;base64," + bytes.toString("base64");
  };
  const paths = new Map<string, number[][]>();
  const key = (scene: string, id: string) => JSON.stringify([scene, id]);
  // Joining two positions with the same name on one tick would invent motion.
  const ambiguous = new Set<string>();
  if (inspect) for (const f of frames) {
    const seen = new Set<string>();
    for (const box of f.objects) {
      if (box.kind === "caption") continue;
      const name = key(f.scene, box.id);
      if (seen.has(name)) ambiguous.add(name);
      seen.add(name);
      if (!paths.has(name)) paths.set(name, []);
      paths.get(name)!.push([box.x + box.width / 2, box.y + box.height / 2]);
    }
  }
  for (const name of ambiguous) paths.delete(name);
  // Limit the number of decoded full-resolution images on a page. Long strips continue on numbered sheets.
  const count = options.compare ? 12 : 24;
  for (let index = 0; index < frames.length; index += count) {
    const group = frames.slice(index, index + count);
    const sheet = index ? out.replace(/\.png$/i, "-" + (sheets.length + 1) + ".png") : out;
    const rows = group.map(f => ({
      ...f, png: read(f), before: f.previous && read(f.previous),
      boxes: inspect ? f.objects.map(o => ({ ...o, path: paths.get(key(f.scene, o.id)) })) : [],
      duration: plan.scenes.find(s => s.id === f.scene)!.duration,
      joins: plan.joins.filter(j => (j.from === f.scene || j.to === f.scene) && j.at <= f.time && f.time <= j.end),
    }));
    await page.evaluate(async ({ rows, width, height, safe, inspect, timebase, from, to, fps, estimated, audio, comparison }) => {
      const portrait = height > width;
      const cols = Math.min(comparison ? 2 : portrait ? 6 : 4, Math.max(rows.length, comparison ? 1 : portrait ? 4 : 2));
      const ratio = width / height;
      document.body.replaceChildren();
      const style = getComputedStyle(document.body);
      const token = (name: string) => style.getPropertyValue(name).trim();
      const line = (root: HTMLElement, text: string, color: string, size = 15) => {
        const item = document.createElement("div");
        item.style.cssText = "overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding-top:var(--space-xs);color:var(" + color + ");font-size:" + size + "px";
        item.textContent = text;
        root.append(item);
      };
      const sec = (n: number) => n.toFixed(3).replace(/0$/, "") + "s";
      line(document.body, (comparison ? "Before / current" : "Scene frames") + "    ·    " + timebase + "  " +
        sec(from) + " – " + sec(to) + "    ·    " + fps + " fps", "--ink", 24);
      line(document.body, ["Pre-export", estimated ? "narration estimated" : "scheduled times", audio ? "audio cues only" : "audio disabled",
        "joins show separate scenes", inspect ? "object bounds & paths   /   dashed " + (safe ? "safe area" : "frame") : ""].filter(Boolean).join("   ·   "), "--mut", 16);
      const grid = document.createElement("div");
      grid.style.cssText = "margin-top:var(--space-m);display:grid;gap:var(--space-l) var(--space-s);grid-template-columns:repeat(" + cols + ",minmax(0,1fr))";
      document.body.append(grid);
      for (const row of rows) {
        const tile = document.createElement("div");
        tile.style.minWidth = "0";
        grid.append(tile);
        const images = document.createElement("div");
        images.style.cssText = "display:flex;gap:var(--space-xs);background:var(--card);align-items:center;justify-content:center";
        tile.append(images);
        const image = async (png: string) => {
          const img = new Image();
          img.src = png;
          await img.decode();
          return img;
        };
        const img = await image(row.png);
        const canvas = document.createElement("canvas");
        canvas.width = portrait ? 480 : 800;
        canvas.height = Math.round(canvas.width / ratio);
        const cell = portrait && comparison ? "36%" : comparison ? "49.5%" : "100%";
        canvas.style.width = cell;
        const ctx = canvas.getContext("2d")!;
        ctx.scale(canvas.width / width, canvas.height / height);
        ctx.drawImage(img, 0, 0, width, height);
        if (row.before) {
          const earlier = await image(row.before);
          earlier.style.cssText = "object-fit:contain;width:" + cell + ";aspect-ratio:" + ratio;
          images.append(earlier);
        }
        images.append(canvas);
        if (inspect) {
          const u = width / canvas.width;
          ctx.lineWidth = u * parseFloat(token("--rule-size"));
          const z = safe ?? { left: 0, right: 0, top: 0, bottom: 0 };
          ctx.strokeStyle = token("--ink");
          ctx.setLineDash([u * 14, u * 8]);
          ctx.strokeRect(z.left, z.top, width - z.left - z.right, height - z.top - z.bottom);
          ctx.setLineDash([]);
          for (const box of row.boxes) {
            const color = token(box.kind === "caption" ? "--acc" : "--acc2");
            ctx.strokeStyle = color;
            if (box.path) {
              ctx.beginPath();
              for (const [x,y] of box.path) ctx.lineTo(x!, y!);
              ctx.stroke();
            }
            ctx.strokeRect(box.x, box.y, box.width, box.height);
            if (box.kind === "caption") continue;
            ctx.font = "bold " + u * 24 + "px " + style.fontFamily;
            const w = ctx.measureText(box.id).width + 12*u;
            const x = Math.max(0, Math.min(box.x, width - w)), y = Math.max(30*u, Math.min(box.y, height));
            ctx.fillStyle = token("--bg");
            ctx.fillRect(x, y - 30*u, w, 30*u);
            ctx.fillStyle = color;
            ctx.fillText(box.id, x + 6*u, y - 6*u);
          }
        }
        line(tile, sec(row.time) + "    " + row.scene + "    #" + row.frame, "--ink", 18);
        line(tile, sec(row.at) + " / " + sec(row.duration) + (row.source !== undefined ? "   clip " + sec(row.source) : ""), "--mut");
        if (comparison) line(tile, !row.previous ? row.unmatched! : "Before " + sec(row.previous.time) +
          (row.previous.changed ? " · PNG changed" : " · Same PNG"), "--acc");
        for (const j of row.joins) line(tile, j.from + " → " + j.to + "   " + j.kind + " " + sec(j.duration), "--acc");
        for (const c of row.active.slice(0, 5))
          line(tile, (c.speaker ?? c.kind) + "   " + (c.text ?? c.id), c.kind === "caption" ? "--acc" : "--acc2");
        if (row.active.length > 5) line(tile, "+" + (row.active.length - 5) + " more cues", "--mut");
        if (row.warnings.length) line(tile, "⚠  " + row.warnings.join(" · "), "--bad");
      }
    }, { rows, width, height, safe, inspect, timebase, from: plan.from, to: plan.to, fps, estimated,
      audio: pitch.audio !== false, comparison: Boolean(options.compare) });
    await page.screenshot({ path: output.temp(sheet), fullPage: true });
    sheets.push(sheet);
  }
  const report = { contract, sheet: out, sheets, manifest: manifest(out), timebase, fps, width, height, safe, inspect,
    estimated, audio: pitch.audio !== false, ...plan, frames, unsampled,
    ...(earlier && {alignment:options.align ?? "time", cueChanges:cueChanges(earlier.cues,plan.cues)}),
    scope: "Scene samples before assembly. No final transitions, mix, frame interpolation or film-wide layers. Bounds only cover marked objects and caption boxes. Cue timing describes duration. Unrecorded beats and dependent starts are estimates. Clip seeks approximate source frames." };
  output.publish(frames, sheets, report);
}
