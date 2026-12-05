import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));

test("composition close-ups keep the complete subject outside the caption lane and enter from the framed overview", async () => {
  const browser = await chromium.launch();
  try {
    for (const position of ["bottom", "top"] as const) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.addInitScript({ content: readFileSync(resolve(HERE, "../../browser/stage.js"), "utf8") });
      await page.goto("about:blank");
      const result = await page.evaluate((captionPos) => {
        document.body.style.margin = "0";
        document.body.innerHTML = '<section id="shot" style="width:1800px;height:950px;margin:40px"><div id="code" style="margin-left:500px;padding-top:400px"><pre style="margin:0;font:24px/1.6 monospace;width:1000px;height:550px">first line\nlast line</pre></div></section>';
        const host = window as unknown as { __stage: { mount(s: unknown): void; renderAt(t: number): void } };
        const scene = {
          target: "#shot", __compositionFrame: true, duration: 30, spoken: 29,
          captionStyle: "subtitle", captionPos, captionEverywhere: true,
          beatTexts: ["A caption remains visible during the close-up."], starts: [0],
          effects: { cursor: { hidden: true }, fade: { in: 0, out: 0 } },
          overlay: { camera: [
            { target: "pre", at: 2, move: 1, hold: 8, return: 1, ring: false, dim: 0 },
            { target: "pre", at: 16, move: 1, hold: 2, scale: 1, ring: false, dim: 0 },
          ] },
        };
        host.__stage.mount(scene);
        const snapshot = (t: number) => {
          host.__stage.renderAt(t);
          const box = document.querySelector("pre")!.getBoundingClientRect();
          const probe = document.createElement("div");
          probe.style.cssText = `position:absolute;height:0;${captionPos === "bottom" ? "bottom:var(--lower-bottom)" : "top:var(--upper-top)"}`;
          document.querySelector("#__st")!.appendChild(probe);
          const boundary = probe.getBoundingClientRect().top;
          probe.remove();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, boundary };
        };
        const before = snapshot(1.999), start = snapshot(2), entering = snapshot(2.001);
        const focused = snapshot(6), late = snapshot(10.999), returned = snapshot(12.001);
        const moves = [2, 11].flatMap((start) => Array.from({ length: 11 }, (_, index) => ({ ...snapshot(start + index / 10), at: start + index / 10 })));
        const highlight = snapshot(17.5);
        const backward = snapshot(6);
        host.__stage.renderAt(12.001);
        const restored = snapshot(1.999);
        return { before, start, entering, focused, late, returned, moves, highlight, backward, restored };
      }, position);
      const frames = [result.focused, result.late, ...result.moves];
      // Stage output rounds translation to .01px and scale to .0001. Allow the
      // resulting subpixel error; the reproduced overshoot was over 13px.
      const rounding = 0.1;
      const covered = frames.filter((box) => position === "bottom" ? box.bottom > box.boundary + rounding : box.top < box.boundary - rounding);
      assert.equal(covered.length, 0, `${position}: the entire subject must stay outside the stable caption lane: ${JSON.stringify(covered)}`);
      for (const box of frames) {
        assert.ok(box.left >= 0 && box.right <= 1920, JSON.stringify(box));
      }
      for (const edge of ["left", "right", "top", "bottom"] as const) {
        assert.ok(Math.abs(result.before[edge] - result.start[edge]) < 0.1, `camera starts from the fitted overview: ${edge}`);
        assert.ok(Math.abs(result.before[edge] - result.entering[edge]) < 0.1, `camera enters continuously: ${edge}`);
        assert.ok(Math.abs(result.before[edge] - result.returned[edge]) < 0.1, `camera returns continuously: ${edge}`);
      }
      assert.deepEqual(result.focused, result.late, "the code, arrow and labels must stay still throughout a reading hold");
      assert.deepEqual(result.focused, result.backward, "backward seeking reproduces the close-up");
      assert.deepEqual(result.before, result.restored, "backward seeking reproduces the overview");
      assert.deepEqual(result.before, result.highlight, "scale:1 highlights without changing the fitted overview");
      await page.close();
    }
  } finally { await browser.close(); }
});

test("ordinary page cameras keep geometric zoom and do not inherit composition caption framing", async () => {
  const browser = await chromium.launch();
  const poses: Array<{ width: number; left: number; top: number }> = [];
  try {
    for (const captionPos of ["bottom", "top"]) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.addInitScript({ content: readFileSync(resolve(HERE, "../../browser/stage.js"), "utf8") });
      await page.goto("about:blank");
      poses.push(await page.evaluate((captionPos) => {
        document.body.style.margin = "0";
        document.body.innerHTML = '<section id="shot" style="width:1800px;height:1800px;padding-top:300px"><pre style="width:1000px;height:100px;margin:0">Ordinary page code</pre></section>';
        const host = window as unknown as { __stage: { mount(s: unknown): void; renderAt(t: number): void } };
        host.__stage.mount({ target: "#shot", duration: 20, __compositionFrame: false,
          captionStyle: "subtitle", captionEverywhere: true, captionPos, beatTexts: ["Ordinary page"], starts: [0],
          overlay: { camera: [{ target: "pre", at: 2, move: 2, hold: 4, scale: 2 }] } });
        host.__stage.renderAt(3);
        const box = document.querySelector("pre")!.getBoundingClientRect();
        return { width: box.width, left: box.left, top: box.top };
      }, captionPos));
      await page.close();
    }
    assert.ok(Math.abs(poses[0]!.width - Math.sqrt(2) * 1000) < 0.1,
      "ordinary pages retain the geometric midpoint; an accidental global affine change gives 1500px");
    assert.deepEqual(poses[0], poses[1], "caption position changes only the composition camera contract");
  } finally { await browser.close(); }
});
