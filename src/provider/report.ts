// Поставщик страницы agentic-report: сцена — отчёт, презентация или лендинг, собранные из
// декларативного Markdown компилятором agentic-report.
//
// Зачем отдельный поставщик, а не `page` с готовым HTML. Отчёт живёт исходником: его правят
// словами, и сцена обязана показывать последнюю правку, а не забытую сборку. Поэтому страница
// собирается при каждой генерации сцены из `report.md`, а камера наезжает на её блоки по тем же
// якорям, что знает сам отчёт: `data-review-target` у блока и id у раздела.
//
// Компилятор — необязательная зависимость: кто не снимает отчёты, его не ставит. Договор
// поставщика синхронный, а `buildReport` — асинхронный, поэтому сборка идёт отдельным процессом.
import { selectedComposition } from "../report-composition.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { KindSpec, Provider } from "./types.js";
import type { Film, RawScene } from "../source.js";
import { SourceError } from "../source.js";
import { msg } from "../msg.js";
import { PRODUCT_ROOT } from "../self-hash.js";

/**
 * Поля наезда и подсветки — те же, что у готовой страницы: отчёт в кадре — плотный экран, и
 * зритель узнаёт место, о котором говорит речь, а не читает страницу целиком.
 */
const report: KindSpec = {
  about: "a page built by agentic-report from Markdown; composition/object/cue actions bind bN anchors to measured narration, a composition target fits its overview and automatic close-ups outside the caption lane, and other blocks use data-review-target or section id",
  fields: ["report", "target", "mustRead", "zoom", "spotFrom", "focus", "at"],
  // Язык отчёта — язык его исходника: переводится файлом (`report.ru`), а не полем.
  shown: [],
  staging: ["report", "target", "mustRead", "zoom", "spotFrom", "focus", "at"],
  required: [["report"]],
  offline: true,
  silentOk: true,
  check: {
    mustReadSize: 16,
    targetShareRawMax: 0.5,
    targetShareFullMax: 1.15,
    coverShareMin: 0.85,
    targetShareMin: 0.002,
  },
  effects: {
    zoom: { from: "5%", to: "35%" },
    spot: { from: "55%", to: "100%" },
    cursor: { hidden: true, from: 0, to: 0.01, start: [-500, -500] },
    caption: { from: 9999 },
    fade: { in: 0.3, out: 0.3 },
  },
};

/**
 * Где лежит компилятор: у проекта, который снимает, либо рядом с самим инструментом. Пакет отдаёт
 * только ESM-экспорт, и `require.resolve` его не видит, поэтому каталог ищется подъёмом по
 * `node_modules`, а вход — по полю `exports` его манифеста.
 */
export function resolveReport(filmDir: string, packageRoot?: string): { root: string; entry: string } {
  const required = JSON.parse(readFileSync(join(PRODUCT_ROOT, "package.json"), "utf8")).peerDependencies["agentic-report"];
  const install = "npm install --save-dev --save-exact agentic-report@" + required;
  function compiler(root: string) {
    const manifest = join(root, "package.json");
    if (!existsSync(manifest)) throw new SourceError(msg("report.noCompiler", { install }));
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    if (pkg.version !== required) {
      throw new SourceError(msg("report.compilerVersion", { version: pkg.version ?? "?", install }));
    }
    const dot = pkg.exports?.["."];
    const rel = typeof dot === "string" ? dot : dot?.import;
    if (pkg.name !== "agentic-report" || typeof rel !== "string" || !rel || !existsSync(join(root, rel))) {
      throw new SourceError(msg("report.noCompiler", { install }));
    }
    return { root, entry: join(root, rel) };
  }
  if (packageRoot !== undefined) {
    const selected = compiler(resolve(packageRoot));
    const local = resolve(filmDir, "node_modules", "agentic-report");
    if (existsSync(local) && realpathSync(local) !== realpathSync(selected.root)) {
      compiler(local);
      throw new SourceError(msg("report.conflict", { local }));
    }
    return selected;
  }
  for (const start of [resolve(filmDir), PRODUCT_ROOT]) {
    for (let dir = start; ; dir = dirname(dir)) {
      const root = join(dir, "node_modules", "agentic-report");
      if (existsSync(root)) return compiler(root);
      if (dirname(dir) === dir) break;
    }
  }
  throw new SourceError(msg("report.noCompiler", { install }));
}

/**
 * Верхняя панель отчёта и всё, что из неё открывается, — переключатели схемы и темы, ревью, — в
 * ролике ничего не делают и только занимают кадр: сцена снимает страницу без панели, если автор не
 * назвал эти ключи сам в метаданных отчёта.
 */
const SCENE_DEFAULTS = { topbar: false, review: false, schemeToggle: false, themeSwitcher: false };

export interface ReviewedComposition {id:string; cues:Array<Record<string,string>>}
export async function reviewCompositions(dir: string, fields: Record<string,string|undefined>): Promise<ReviewedComposition[]> {
  const compiler = await import(pathToFileURL(resolveReport(dir).entry).href);
  const input = resolve(dir, fields.report!);
  const { structure } = await compiler.inspectReport({ input, format: "single-file" });
  const all: ReviewedComposition[] = structure.compositions ?? [];
  if (!all.length || !fields.target) return all;
  // A direct ID selects the compiled stage without opening a browser. Other CSS
  // selectors use the same DOM lookup as filming, including descendant targets.
  const direct = /^\[data-composition-id\s*=\s*(?:"([\w-]+)"|'([\w-]+)'|([\w-]+))\s*\]$/.exec(fields.target);
  const exact = direct && all.find(c => c.id === (direct[1] ?? direct[2] ?? direct[3]));
  if (exact) return [exact];
  const temporary = await mkdtemp(join(tmpdir(),"sc-review-scope-"));
  try {
    const output = join(temporary,"page.html");
    await compiler.buildReport({input, output, format:"single-file", manifestDefaults:SCENE_DEFAULTS});
    const {chromium} = await import("playwright");
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({javaScriptEnabled:false});
      await page.route(/^https?:/, route => route.abort());
      await page.goto(pathToFileURL(output).href);
      const id = await page.evaluate(selectedComposition,fields.target);
      if (id === null) throw new SourceError(`Report camera target is missing: ${fields.target}`);
      return id ? all.filter(c => c.id === id) : all;
    } finally { await browser.close(); }
  } finally { await rm(temporary,{recursive:true,force:true}); }
}

export const reportProvider: Provider = {
  name: "report",
  kinds: () => ({ report }),
  validate: (scene: RawScene, film: Film): void => {
    const file = resolve(film.dir ?? ".", String(scene.fields.report ?? ""));
    if (!existsSync(file)) throw new SourceError(msg("report.notFound", { id: scene.id, path: file }));
  },
  page: (scene: RawScene, outDir: string, film: Film): string => {
    const input = resolve(film.dir ?? ".", String(scene.fields.report ?? ""));
    if (!existsSync(input)) throw new SourceError(msg("report.notFound", { id: scene.id, path: input }));
    const { entry } = resolveReport(film.dir ?? ".");
    // Компилятор читает исходник по его настоящему пути: от имени файла зависят цели камеры.
    // Умолчания панели передаются отдельно; собственные метаданные автора остаются сильнее.
    const output = join(outDir, `${scene.id}.html`);
    const script = "const [entry, input, output, defaults] = process.argv.slice(1);"
      + "import(require('node:url').pathToFileURL(entry).href)"
      + ".then(m => m.buildReport({ input, output, format: 'single-file', manifestDefaults: JSON.parse(defaults) }))"
      + ".then(result => process.stdout.write(JSON.stringify(result.sourceFiles ?? null)))"
      + ".catch((e) => { console.error(e && e.message ? e.message : String(e)); process.exit(1); });";
    const r = spawnSync(process.execPath, ["-e", script, entry, input, output, JSON.stringify(SCENE_DEFAULTS)], { encoding: "utf8" });
    if (r.status !== 0 || !existsSync(output)) {
      throw new SourceError(msg("report.buildFailed", { id: scene.id, why: (r.stderr || r.stdout || "").trim().split("\n")[0] ?? "" }));
    }
    const inputs: unknown = JSON.parse(r.stdout);
    if (!Array.isArray(inputs) || !inputs.every(path => typeof path === "string")) throw new SourceError("Report compiler must supply its source files.");
    film.recordInputs?.(inputs);
    return output;
  },
};
