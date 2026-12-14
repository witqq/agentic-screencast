#!/usr/bin/env node
// Проверка признака слайда по кадру: объём текста, кегли, графический
// элемент, подложка. Значения снимаются с документа на остановленном
// кадре, поэтому проверка машинная, а не на глаз.
//
// Запуск: slide-check.js pitch.json [момент_в_долях_сцены]
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { specOf } from "./source.js";
import { inspectFrame } from "./frame-criteria.js";
import { mountScenePage, seekScenePage } from "./scene-browser.js";
import { approximateScene, stageFrame } from "./scene-stage.js";
import { cameraIssue, inspectSceneFocus, type FocusCheck, type SceneIssue } from "./focus-check.js";

const HERE = dirname(fileURLToPath(import.meta.url));
// Пороги приёмки объявляет ПОСТАВЩИК материала: слайд разрежен и его
// текст читают, экран плотен и от него нужно узнавание, а чужой материал
// вправе мерить себя своими числами. Проверка их не выдумывает и не
// помнит — она спрашивает у того, кто сцену нарисовал.
//
// Что каждое число значит, объяснено там же, где объявлено. Здесь
// остаётся только то, как они применяются:
//
//   mustRead   — обещанное репликой найдено, помещается ЦЕЛИКОМ и читаемо;
//   targetFits — цель не вылезает за кадр (ловит переувеличение);
//   rawMax     — цель без увеличения занимает меньше половины кадра,
//                иначе целью объявили бы весь макет и увеличивать нечего;
//   coverShare — страница закрывает собой кадр, а не уехала в угол;
//   targetMin  — у цели ненулевая площадь: вырожденная в точку цель
//                уводит весь кадр под затемнение.
//
// Порог, которого поставщик не назвал, не применяется вовсе: молчаливое
// умолчание вернуло бы числа в ядро под другим именем.
const NO_LIMITS: Record<string, number> = {};

const PITCH_FILE = resolve(process.argv[2] ?? resolve(HERE, "pitch.json"));
const SRC = dirname(PITCH_FILE);
const pitch = JSON.parse(readFileSync(PITCH_FILE, "utf8"));
const at = Number(process.argv[3] ?? 0.9);

const browser = await chromium.launch();
const rows: Array<Record<string, unknown>> = [];
const focus: FocusCheck[] = [];
const sceneIssues: SceneIssue[] = [];
for (const s of pitch.scenes) {
  const spec = specOf(s, pitch.providers ?? {});
  // Готовый клип этим признаком не судится вовсе. Признак меряет КАДР
  // НАРИСОВАННОЙ страницы: объём текста, кегль, контраст, покрытие, —
  // а материал видеосцены уже снят и смонтирован, и открывать его
  // браузером как страницу бессмысленно: в документе оказывается один
  // элемент видео без текста, и сцена всегда объявлялась негодной
  // по нулевому объёму текста. Что у такой сцены проверяют, сказано
  // в строке отчёта: измерения готового файла.
  if (spec.video) {
    rows.push({ id: s.id, page: s.page, criterion: "video", limits: {}, ok: true,
      note: "готовый клип: признак кадра неприменим, качество меряется по готовому файлу" });
    continue;
  }
  const prepared = approximateScene({ ...s, beats: s.beats ?? [] }, pitch, SRC, {
    codeStyle: process.argv.includes("--code-style"),
  });
  const frameOptions = stageFrame(pitch, s);
  const { context: ctx, page, authoredMotion, invalidTarget, issue } = await mountScenePage(browser, { ...prepared,
    ...(frameOptions.crop ? { __layerPart: "scene" as const } : {}),
  }, frameOptions, {
    inspect: "frame",
    inspectFocus: (s.beats ?? []).some((beat: { focus?: unknown }) => Boolean(beat.focus)),
  });
  if (invalidTarget) sceneIssues.push(cameraIssue(s.id, invalidTarget));
  const bindings = await inspectSceneFocus(page, s.id, authoredMotion);
  focus.push(...bindings);
  if (issue) {
    sceneIssues.push({ scene: s.id, ...issue });
    const limits = spec.check ?? NO_LIMITS;
    rows.push({ id: s.id, page: s.page, criterion: limits.mustReadSize === undefined ? "slide" : "screen", limits, ok: false });
    await ctx.close();
    continue;
  }
  const sceneReady = !invalidTarget && !bindings.some(row => row.status === "failed");
  await seekScenePage(page, prepared.duration * at);

  rows.push(await inspectFrame(page,frameOptions,spec,s,sceneReady));
  await ctx.close();
}
await browser.close();

const bad = rows.filter((r) => !r.ok);
// Разбивка по видам — чтобы подмена вида сцены была видна в отчёте,
// а не служила способом погасить красную сцену.
const byKind = (k: string): unknown[] => rows.filter((r) => r.criterion === k).map((r) => r.id);
console.log(JSON.stringify({
  // Пороги печатаются те, по которым судили: они пришли от поставщиков
  // и у разных сцен могут быть разными.
  limits: Object.fromEntries(rows.map((r) => [r.id as string, r.limits])),
  scenes: rows.length,
  byCriterion: { slide: byKind("slide"), screen: byKind("screen"), video: byKind("video") },
  failed: bad.map((r) => ({ id: r.id, criterion: r.criterion, chars: r.chars,
    pageContent: r.pageContent, coverShare: r.coverShare, contrast: r.contrast, unreadable: r.unreadable,
    placeholders: r.placeholders, overflow: r.overflow,
    minBody: r.minBody, effBody: r.effBodyInfo, targetShare: r.targetShare,
    targetShareFull: r.targetShareFull, targetShareRaw: r.targetShareRaw,
    mustRead: r.mustRead, graphic: r.graphic })),
  focus,
  sceneIssues,
  rows,
}, null, 1));
process.exit(bad.length ? 1 : 0);
