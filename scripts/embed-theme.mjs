#!/usr/bin/env node
// Слой композиции (dist/browser/stage.js) исполняется в странице и ничего не импортирует. Тема,
// с которой он рисует, приходит со сценой; сцена без темы (прямой вызов слоя из проверки или
// теста) получает ночную тему — ту же, что носит ролик без темы. Её набор берётся из таблицы тем
// (dist/theme.js) при сборке, а не записывается второй копией в коде слоя.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve(process.argv[2] ?? "dist");
const { resolveTheme } = await import(resolve(dist, "theme.js"));
const { clippedRect, intersectsVisibleRect } = await import(resolve(dist, "dom-visibility.js"));
const { createPageTimeline, frameSubjects, projectRect, takePosition } = await import(resolve(dist, "page.js"));
const { applyListings } = await import(resolve(dist, "linked-code.js"));
const { directScene } = await import(resolve(dist, "direction.js"));
const { takeGeometry } = await import(resolve(dist, "take-log.js"));
const file = resolve(dist, "browser/stage.js");
const body = readFileSync(file, "utf8").replace(/^window\.__scThemeDefault = .*\n/u, "");
// Keep stage.js standalone for both the renderer and the atlas player.
const start = "window.__stage = (() => {\n";
const geometry = [clippedRect, intersectsVisibleRect, frameSubjects, projectRect, takeGeometry, takePosition, applyListings, directScene, createPageTimeline]
  .map(fn => `    const ${fn.name} = ${fn};\n`).join("");
if (!body.includes(start)) throw new Error("Cannot locate the browser stage initializer.");
const stage = body.includes(start + geometry) ? body : body.replace(start, () => start + geometry);
writeFileSync(file, `window.__scThemeDefault = ${JSON.stringify(resolveTheme(undefined))};\n${stage}`);
