import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { resolveEvents } from "../../events.js";
import { ff } from "../../voice/audio.js";

test("wide and close views share transparent frames, motion and a corrected WAV envelope after rewind", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-sequence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  ff(["-f", "lavfi", "-i", "sine=sample_rate=48000:frequency=400:duration=0.8", join(dir, "voice.wav")]);
  const events = resolveEvents({ beats: [], eventCues: [{ id: "reply", at: .2, file: "voice.wav" }] },
    { starts: [], ends: [] }, dir);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html data-sc-page><body>
    <canvas width="128" height="96"></canvas><canvas width="128" height="96"></canvas>
    <script>
      const frames = ["red", "blue"].map(color => {
        const image = new Image();
        image.src = "data:image/svg+xml," + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' +
          '<circle cx="16" cy="16" r="13" fill="' + color + '"/></svg>');
        return {image, pivot:{x:16,y:16}};
      });
      window.ready = Promise.all(frames.map(frame => frame.image.decode()));
      window.renderAt = (time, api) => {
        const path = api.path(time, [{at:"reply",x:40,y:48},{at:api.moment("reply").end,x:88,y:48}]);
        const face = api.pose(api.sequence(time, "reply", frames), path);
        const open = api.mouth(time, "reply", [{start:.4, end:.5, open:0}]);
        document.querySelectorAll("canvas").forEach((canvas, index) => {
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "lime";
          ctx.fillRect(0,0,128,96);
          api.layer(ctx, api.camera(time, [[0,.5,.5,index+1]], canvas), () => {
            api.draw(ctx, face);
            ctx.fillStyle = "black";
            ctx.fillRect(face.x-4, face.y+1, 8, 6*open);
          });
        });
      };
    </script></body></html>`);
  await page.evaluate("window.ready");
  await page.addScriptTag({ content: readFileSync(new URL("../../browser/stage.js", import.meta.url), "utf8") });
  await page.evaluate(events => window.__stage.mount({ duration: 2, events }), events);
  const sample = (time: number, wideX: number, closeX: number) => page.evaluate(([time, wideX, closeX]) => {
    window.renderAt!(time);
    return Array.from(document.querySelectorAll("canvas"), (canvas, i) => {
      const ctx = canvas.getContext("2d")!;
      const x = i ? closeX : wideX, scale = i ? 2 : 1;
      const pixel = (dx: number, dy: number) => [...ctx.getImageData(x + scale*dx, 48 + scale*dy, 1, 1).data];
      return { face: pixel(0,-9), corner: pixel(-12,-12), mouth: pixel(0,3), image: canvas.toDataURL() };
    });
  }, [time, wideX, closeX]);
  const before = await sample(.4, 52, 40);
  const closed = await sample(.6, 64, 64);
  const after = await sample(.7, 70, 76);
  const red = [255,0,0,255], blue = [0,0,255,255], black = [0,0,0,255], green = [0,255,0,255];
  for (const i of [0, 1]) {
    assert.deepEqual([before[i].face, before[i].mouth, before[i].corner], [red, black, green]);
    assert.deepEqual([closed[i].face, closed[i].mouth], [blue, blue]);
    assert.deepEqual([after[i].face, after[i].mouth], [blue, black]);
  }
  assert.deepEqual(await sample(.6, 64, 64), closed);
  assert.deepEqual(await sample(.4, 52, 40), before);
});
