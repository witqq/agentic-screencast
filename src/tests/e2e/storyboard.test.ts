import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { generateFrom } from "../../generate.js";
import { renderScene } from "../../render.js";
import { inspectFrame } from "../../frame-criteria.js";
import { mountScenePage, seekScenePage } from "../../scene-browser.js";
import { approximateScene, stageFrame } from "../../scene-stage.js";
import { specOf, type Pitch } from "../../source.js";

test("the first frame shows just the selected passage and its full illustration until the cut", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-passage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const intro = "От берега отошёл последний паром. Почтальон остался на причале с письмом для смотрителя маяка.";
  writeFileSync(join(dir, "map.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100" fill="teal"/></svg>');
  writeFileSync(join(dir, "book.md"), [
    "<!-- fragment: port -->", "## Ночная почта", "![порт](map.svg)", intro, "<!-- секрет -->", "<!-- /fragment -->",
    "<!-- fragment: call -->", "## Ответ с маяка", "**Смотритель.** Вижу ваш фонарь!", "<!-- /fragment -->",
  ].join("\n"));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [format, theme] of [["landscape", "daylight"], ["vertical", "midnight"], ["square", "daylight"]]) {
    const file = join(dir, "story.md");
    writeFileSync(file, ["# Film", 'voice: {"engine":"stub"}', "lang: ru", "audio: false", "theme: " + theme, "format: " + format,
      'frame: {"scale":1}', "", "{{board: book.md#port}}", "{{board: book.md#call}}"].join("\n"));
    const generated = generateFrom(file);
    const film: Pitch = JSON.parse(readFileSync(generated.pitchFile, "utf8"));
    const frame = stageFrame(film);
    const safe = film.safe ?? { left: 0, right: 0, top: 0, bottom: 0 };
    assert.equal(film.scenes.length, 2);
    for (const scene of film.scenes) {
      const material = approximateScene(scene, film, dir);
      const { page, context } = await mountScenePage(browser, material, frame);
      await seekScenePage(page, 0);
      const expected = scene.id === "port" ? "Ночная почта " + intro : "Ответ с маяка Смотритель. Вижу ваш фонарь!";
      const copy = await page.evaluate(() => document.body.innerText.replace(/\s+/gu, " ").trim());
      assert.equal(copy, expected);
      const emphasis = await page.evaluate(() => [...document.querySelectorAll("strong")].filter(el =>
        Number(getComputedStyle(el).fontWeight) > Number(getComputedStyle(el.parentElement!).fontWeight)).map(el => el.textContent));
      assert.deepEqual(emphasis, scene.id === "port" ? [] : ["Смотритель."]);
      assert.doesNotMatch(await page.content(), /секрет|map\.svg/u);
      const first = await page.screenshot();
      await seekScenePage(page, material.duration - 0.1);
      assert.ok(first.equals(await page.screenshot()), scene.id + " must hold the same image and text from the first frame");
      const check = await inspectFrame(page, frame, specOf(scene, {}), scene, true);
      assert.ok(check.ok, JSON.stringify(check.reasons));
      assert.equal(await page.evaluate(() => document.body.dataset.overflow), undefined);
      const parts = await page.evaluate(() => [...document.querySelectorAll("img,h1,p")].map(el => {
        const { top, left, bottom, right } = el.getBoundingClientRect();
        const whole = !(el instanceof HTMLImageElement) || (el.naturalWidth > 0 && getComputedStyle(el).objectFit === "contain");
        return { top, left, right, bottom, whole, visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) };
      }));
      assert.equal(parts.length, scene.id === "port" ? 3 : 2);
      for (const [i, part] of parts.entries()) {
        assert.ok(part.whole && part.visible && part.top >= safe.top && part.bottom <= frame.height - safe.bottom
          && part.left >= safe.left && part.right <= frame.width - safe.right, JSON.stringify(part));
        for (const other of parts.slice(i + 1))
          assert.ok(part.right <= other.left || part.bottom <= other.top || part.left >= other.right || part.top >= other.bottom);
      }
      await context.close();
    }
  }
});

test("a hand-set passage too long for one frame reports overflow to the renderer", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-passage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "story.md");
  writeFileSync(file, ["# Film", 'voice: {"engine":"stub"}', "audio: false", 'frame: {"width":960,"height":540,"scale":1}',
    "", "## notes · slides.passage", "duration: 4", "body: " + "The night crossing. ".repeat(65)].join("\n"));
  const film: Pitch = JSON.parse(readFileSync(generateFrom(file).pitchFile, "utf8"));
  const result = await renderScene(approximateScene(film.scenes[0], film, dir), { ...stageFrame(film), at: 0 });
  assert.ok((result.overflow ?? 0) > 0);
});
