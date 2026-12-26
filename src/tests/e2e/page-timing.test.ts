import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { parseSource, toPitch, visualScript } from "../../compiler.js";
import { createPageTimeline } from "../../page.js";
import { ff } from "../../voice/audio.js";
import { approximateScene, stageFrame } from "../../scene-stage.js";
import { mountScenePage, seekScenePage } from "../../scene-browser.js";

test("a standalone page receives the same voice envelope and moments as the renderer without file names", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-timing-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const path = join(dir, "story.md");
  ff(["-f", "lavfi", "-i", "sine=sample_rate=48000:frequency=440:duration=1", join(dir, "private.wav")]);
  writeFileSync(path, `# Welcome
lang: en
voice: {"engine":"stub"}
frame: {"width":640,"height":360,"fps":10}

## hello · page
page: welcome.html
duration: 3
events: [{"id":"reply","at":"@hello+0.3","file":"private.wav","speaker":"A","length":0.6,"fadeOut":0.2}]

@moment hello
Good morning.`);
  writeFileSync(join(dir,"welcome.html"), `<!doctype html><html data-sc-page><body><output></output><script>
    window.renderAt = (time, api) => {
      document.querySelector("output").textContent = JSON.stringify([api.moment("hello"),api.moment("reply"),api.mouth(time,"reply")]);
    };
  </script></body></html>`);
  const source = parseSource(path);
  const script = await visualScript(path, source);
  const timing = script.scenes[0].timeline;
  assert.ok(timing);
  const body = JSON.stringify(timing);
  assert.ok(!body.includes("private.wav") && !body.includes(dir));
  const autonomous = createPageTimeline(JSON.parse(body));
  assert.ok(autonomous.mouth(.45, "reply") > .9);
  assert.ok(autonomous.mouth(.86, "reply") < .5);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const pitch = toPitch(source);
  const scene = approximateScene(pitch.scenes[0], pitch, dir);
  const {page} = await mountScenePage(browser, scene, stageFrame(pitch));
  for (const time of [.45, .86, 2, .45]) {
    await seekScenePage(page, time);
    assert.deepEqual(JSON.parse(await page.locator("output").innerText()), [
      autonomous.moment("hello"), autonomous.moment("reply"), autonomous.mouth(time,"reply"),
    ]);
  }
});
