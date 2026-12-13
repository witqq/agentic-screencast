// Как клип другой пропорции ложится в кадр ролика.
//
// `contain` (умолчание) — клип целиком, по бокам или сверху и снизу поля цвета темы: так снятый
// интерфейс не теряет ни края. `cover` — клип заполняет кадр целиком, лишнее срезается; точка
// `x y` (доли клипа, 0.5 0.5 — середина) говорит, какую его часть держать в кадре. Так ставят
// чужие клипы — квадратные, 4:3, вертикальные — в фильм без полей.
import { msg } from "./msg.js";

/** Вписывание клипа: режим и точка, которую `cover` держит в кадре. */
export interface Fit { mode: "contain" | "cover"; x: number; y: number }

/** Поле `fit`: `contain`, `cover`, `cover 0.5 0.3` или `{"mode":"cover","x":0.5,"y":0.3}`. */
export function parseFit(raw: string): Fit {
  const text = raw.trim();
  let v: Record<string, unknown>;
  if (text.startsWith("{")) {
    try { v = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error(msg("fit.form")); }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(msg("fit.form"));
    for (const k of Object.keys(v)) if (!["mode", "x", "y"].includes(k)) throw new Error(msg("source.unknownProperty", { field: "fit", key: k }));
  } else {
    const [mode, x, y] = text.split(/\s+/);
    v = { mode, ...(x !== undefined ? { x: Number(x) } : {}), ...(y !== undefined ? { y: Number(y) } : {}) };
  }
  if (v.mode !== "contain" && v.mode !== "cover") throw new Error(msg("fit.mode", { mode: String(v.mode) }));
  if (v.mode === "contain" && (v.x !== undefined || v.y !== undefined)) throw new Error(msg("fit.coverPoint"));
  const share = (k: "x" | "y"): number => {
    if (v[k] === undefined) return 0.5;
    const n = Number(v[k]);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error(msg("fit.share", { field: `fit.${k}` }));
    return n;
  };
  return { mode: v.mode, x: share("x"), y: share("y") };
}

/**
 * Фильтр ffmpeg, который кладёт клип в кадр w×h: `contain` — вписать и добить полями `fill`,
 * `cover` — заполнить и срезать лишнее вокруг точки фокуса.
 */
export function fitFilter(fit: Fit | undefined, w: number, h: number, fill: string): string {
  if (fit?.mode === "cover") {
    return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-${w})*${fit.x}:(ih-${h})*${fit.y}`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:-1:-1:color=${fill}`;
}

/**
 * Прямоугольник в долях клипа → в доли кадра, как клип в него ложится: `contain` вписывает и
 * центрирует, `cover` заполняет и срезает лишнее вокруг точки фокуса (та же арифметика, что у
 * `fitFilter`). Так элемент, записанный в дубле, находится в кадре без ручного замера.
 */
export function clipToFrame(rect: readonly [number, number, number, number], clip: { width: number; height: number },
  frame: { width: number; height: number }, fit: Fit | undefined): [number, number, number, number] {
  const cover = fit?.mode === "cover";
  const k = cover ? Math.max(frame.width / clip.width, frame.height / clip.height) : Math.min(frame.width / clip.width, frame.height / clip.height);
  const sw = clip.width * k, sh = clip.height * k;
  const ox = cover ? -(sw - frame.width) * fit!.x : (frame.width - sw) / 2;
  const oy = cover ? -(sh - frame.height) * fit!.y : (frame.height - sh) / 2;
  // A point can leave the viewport. Keep it unclamped until its consumer
  // decides whether to clip a cursor path or discard an invisible click.
  const x = (ox + rect[0] * sw) / frame.width, y = (oy + rect[1] * sh) / frame.height;
  if (rect[2]===0 && rect[3]===0) return [x,y,0,0];
  const x0 = Math.max(0,ox/frame.width,x), y0 = Math.max(0,oy/frame.height,y);
  const x1 = Math.min(1,(ox+sw)/frame.width, (ox + (rect[0] + rect[2]) * sw) / frame.width), y1 = Math.min(1,(oy+sh)/frame.height, (oy + (rect[1] + rect[3]) * sh) / frame.height);
  const r = (v: number): number => Math.round(v * 10000) / 10000;
  const extent = (start:number,end:number) => Math.max(0,Math.min(1-r(start),r(end-start)));
  return [r(x0), r(y0), extent(x0,x1), extent(y0,y1)];
}

/** A required area cannot use the zero-sized representation of a cursor point. */
export function namedClipArea(ref:string, rect:Parameters<typeof clipToFrame>[0],
  clip:Parameters<typeof clipToFrame>[1]|undefined, frame:Parameters<typeof clipToFrame>[2],fit:Fit|undefined) {
  if(!clip || ![clip.width,clip.height].every(v=>Number.isFinite(v)&&v>0))throw new Error(ref+": recorded size required");
  if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite))throw new Error(ref+": invalid recording area");
  const area=clipToFrame(rect,clip,frame,fit);
  if (!area.every(Number.isFinite) || area[2]<=0 || area[3]<=0) {
    throw new Error(`${ref}: recorded target outside frame after fitting`);
  }
  return area;
}
