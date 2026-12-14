// Технические измерения общие для самостоятельной и делегированной выдачи.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { buildEdition, verifyDeliveryReport } from "./delivery.js";
import { narrationFindings, type NarrationMode } from "./narration.js";
import { lint } from "./lint.js";
import { msg } from "./msg.js";
import { isAdvisory } from "./rules.js";
import type { Source } from "./source.js";
import { parseStills, stillName, stillSteps } from "./stills.js";

export interface HandoverCheck { name: string; passed: boolean; findings: unknown[] }
export interface Handover { verdict: "pass" | "fail"; film?: string; outputMd5?: string; checks: HandoverCheck[]; advisories: unknown[] }

/** Отчёт сборки: названный роликом или самый свежий `*.report.json` рядом со сценарием. */
function reportOf(dir: string, film?: string): string | undefined {
  if (film) {
    const r = resolve(dir, film).replace(/\.[^./]+$/u, "") + ".report.json";
    return existsSync(r) ? r : undefined;
  }
  const all = readdirSync(dir).filter((f) => f.endsWith(".report.json")).map((f) => join(dir, f));
  return all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

const minimumCodeContrast = 4.5;
type CodeStyle = { distinct: boolean; minimumContrast?: number | null };
interface StyleFrame {beat:number; codeStyles?: CodeStyle[]}

export function codeBlockStyleProblem(block: CodeStyle): string | undefined {
  if (!block.distinct) return "monochrome code block";
  if (block.minimumContrast == null || !Number.isFinite(block.minimumContrast)) return "code contrast cannot be measured on this background";
  if (block.minimumContrast < minimumCodeContrast) {
    return "code contrast " + block.minimumContrast.toFixed(2) + " is below " + minimumCodeContrast;
  }
}
export function codeStyleFindings(data:{codeStyle?:boolean;scenes?:{id:string;video?:boolean;frameObservations?:StyleFrame[]}[]; beats?:{scene:string;index:number}[]}): string[] {
  if (!data.codeStyle) return ["Build with --code-style"];
  let observed = 0;
  const findings:string[] = [];
  for (const scene of data.scenes ?? []) {
    const frames = scene.frameObservations ?? [];
    // Captured interface footage has no DOM code tokens. Its quality is audited by the video producer.
    if (scene.video && !frames.length) continue;
    for (const b of (data.beats ?? []).filter(b=>b.scene===scene.id)) {
      if (!frames.some(f=>f.beat===b.index && Array.isArray(f.codeStyles))) findings.push(scene.id+"/b"+(b.index+1)+": no style sample");
    }
    for (const f of frames) for (const [i,block] of (f.codeStyles ?? []).entries()) {
      observed++;
      const problem = codeBlockStyleProblem(block);
      if (problem) findings.push(scene.id + "/b" + (f.beat + 1) + ": " + problem + " (" + (i + 1) + ")");
    }
  }
  if (!observed) findings.push("No visible syntax-coloured code observed");
  return [...new Set(findings)];
}

interface HandoverOptions { film?: string; narration?: NarrationMode; codeStyle?: boolean; technical?: boolean; checklist?: boolean }
interface StillRow { file: string; scene: string; moment: string }
interface HandoverReport {
  out?: string; only?: string;
  audit?: { issues?: unknown[]; expected?: { fps?: number } };
  scenes?: { id: string; frames?: number }[];
  warnings?: unknown[];
  stills?: StillRow[];
}

function sameStillFile(path: string, expected: string): boolean {
  return typeof path === "string" && (resolve(path) === expected ||
    (existsSync(path) && existsSync(expected) && realpathSync(path) === realpathSync(expected)));
}

export function stillFindings(report: HandoverReport, film: string, source?: Source): string[] {
  const rows = report.stills ?? [];
  const findings = rows.filter(row => !existsSync(row.file) || !statSync(row.file).isFile() || !statSync(row.file).size)
    .map(row => msg("handover.stillMissing", { file: row.file }));
  const output = film.replace(/\.[^./]+$/u, "") + ".stills";
  let index = 0;
  for (const scene of source?.scenes ?? []) {
    if (!scene.fields.stills) continue;
    for (const still of parseStills(scene.fields.stills, scene.id)) {
      const fps = report.audit?.expected?.fps ?? 0;
      const frames = report.scenes?.find(row => row.id === scene.id)?.frames ?? 0;
      if (still.every !== undefined && (!(fps > 0) || !Number.isInteger(frames) || frames < 1)) {
        findings.push(msg("handover.stillObservation", { scene: scene.id, at: still.at }));
        continue;
      }
      const moments = still.every === undefined ? [still.at] : stillSteps(still.every, frames / fps, fps).map(t => `${t.toFixed(2)}s`);
      for (const moment of moments) {
        const row = rows[index];
        const file = resolve(output, stillName(index, scene.id, { ...still, at: moment }));
        index++;
        if (row?.scene !== scene.id || row.moment !== moment || !sameStillFile(row.file, file)) {
          findings.push(msg("handover.stillObservation", { scene: scene.id, at: moment }));
        }
      }
    }
  }
  return findings;
}

export async function handover(storyFile: string, { film, narration, codeStyle, technical, checklist: required }: HandoverOptions = {}): Promise<Handover> {
  const story = resolve(storyFile);
  const dir = dirname(story);
  const checks: HandoverCheck[] = [];
  const check = (name: string, findings: unknown[]): void => { checks.push({ name, passed: findings.length === 0, findings }); };

  // Match build --out in the current directory while retaining scenario-relative film paths.
  if (film && existsSync(film) && !existsSync(resolve(dir, film))) film = resolve(film);
  const reportFile = reportOf(dir, film);
  const data = reportFile ? JSON.parse(readFileSync(reportFile, "utf8")) : undefined;
  const advisories: unknown[] = [];
  if (!technical) {
    const lintFindings = lint(story, undefined, data ? buildEdition(data) : undefined);
    advisories.push(...lintFindings.filter(isAdvisory));
    check("lint", lintFindings.filter((f) => !isAdvisory(f)));
  }

  let filmFile: string | undefined;
  let outputMd5: string | undefined;
  if (!reportFile) {
    check("build", [msg("handover.noReport", { dir })]);
  } else {
    if (codeStyle) check("code-style", codeStyleFindings(data));
    if (narration) check("narration", narrationFindings(data,narration));
    const report = data as HandoverReport;
    filmFile = resolve(dir, film ?? report.out ?? reportFile.replace(/\.report\.json$/u, ".mp4"));
    const missing = !existsSync(filmFile) || !statSync(filmFile).isFile() || statSync(filmFile).size === 0
      ? [msg("handover.filmMissing", { file: filmFile })] : [];
    const partial = report.only ? [msg("handover.partial", { scene: report.only })] : [];
    // Ролик, собранный до последней правки сценария, показывает не то, что в сценарии.
    const stale = statSync(reportFile).mtimeMs < statSync(story).mtimeMs ? [msg("handover.stale", { report: reportFile })] : [];
    check("build", [...missing, ...partial, ...stale, ...(report.audit?.issues ?? [])]);
    let source: Source | undefined;
    if (!missing.length && !partial.length && !stale.length && !report.audit?.issues?.length) {
      try {
        const verified = await verifyDeliveryReport(story, filmFile, data);
        outputMd5 = verified.receipt.outputMd5;
        source = verified.source;
        check("delivery", []);
      }
      catch (error) { check("delivery", [(error as Error).message]); }
    }
    if (Array.isArray(report.warnings)) {
      advisories.push(...report.warnings.filter(isAdvisory));
      check("warnings", report.warnings.filter((f) => !isAdvisory(f)));
    } else {
      check("warnings", [msg("handover.noWarnings")]);
    }
    check("stills", stillFindings(report, filmFile, source));
  }

  const checklist = join(dir, "checklist.md");
  if (required || (!technical && existsSync(checklist))) {
    if (!existsSync(checklist)) check("checklist", [msg("handover.noChecklist", { file: checklist })]);
    else {
      const content = readFileSync(checklist, "utf8");
      const open = content.split("\n").filter((l) => /^\s*(?:[-*+]|\d+[.)])\s+\[ \]/u.test(l)).map((l) => l.trim());
      if (required || /^# Film checklist\s*$/mu.test(content)) check("checklist", open);
      else if (open.length) advisories.push({ id: "local-checklist", open: open.length, file: checklist });
    }
  }
  return { verdict: checks.every((c) => c.passed) ? "pass" : "fail", ...(filmFile ? { film: filmFile } : {}), ...(outputMd5 ? {outputMd5} : {}), checks, advisories };
}
