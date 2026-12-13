import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const stageSource = readFileSync(new URL("../../browser/stage.js", import.meta.url), "utf8");

test("authored pages can reconstruct named actions from the measured speech timeline", async () => {
  const browser = await chromium.launch();
  try {
    for (const [lead, received, speechEnd] of [[0.45, 1.65, 3.18], [0.45, 3.24, 4.77]]) {
      const page = await browser.newPage();
      try {
        await page.setContent(`<!doctype html><html data-sc-page><body><p id="result">waiting</p><script>
          window.renderAt = (t, timeline) => {
            const {start,end} = timeline.moment("received");
            document.querySelector("#result").textContent =
              t < start ? "waiting" : t < end ? "receiving" : "delivered";
          };
          </script></body></html>`);
        await page.addScriptTag({ content: stageSource });
        await page.evaluate(({ lead, received, speechEnd }) => window.__stage.mount({
          duration: speechEnd + 1, spoken: speechEnd,
          beatMoments: [null, "received"], starts: [lead, received],
        }), { lead, received, speechEnd });
        const at = async (second: number) => {
          await page.evaluate((t) => window.renderAt!(t), second);
          return page.locator("#result").innerText();
        };
        assert.equal(await at(speechEnd + .5), "delivered");
        assert.equal(await at(received - .02), "waiting");
        assert.equal(await at(received), "receiving");
        assert.equal(await at(speechEnd), "delivered");
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});

test("unknown authored moments fail without a silent fallback and plain pages keep their callback", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><p id="seen"></p><script>
      window.renderAt = function (t) { const received = arguments.length;
        document.querySelector("#seen").textContent = t + ":" + received; };
      </script>`);
    await page.addScriptTag({ content: stageSource });
    await page.evaluate(() => { window.__stage.mount({ duration: 4 }); window.renderAt!(2); });
    assert.equal(await page.locator("#seen").innerText(), "2:1");
    await page.close();

    const author = await browser.newPage();
    await author.setContent(`<html data-sc-page><script>window.renderAt = (t, timeline) => timeline.moment("missing");</script></html>`);
    await author.addScriptTag({ content: stageSource });
    await author.evaluate(() => window.__stage.mount({ duration: 4, starts: [0, 2], beatMoments: [null, "present"] }));
    await assert.rejects(author.evaluate(() => window.renderAt!(2)), /Missing or ambiguous authored page moment: missing/);
  } finally { await browser.close(); }
});

test("custom pages seek in both directions and hold a measured or silent interval", async () => {
  const browser = await chromium.launch();
  try {
    for (const named of [true, false]) {
      const page = await browser.newPage();
      await page.setContent(`<html data-sc-page><body><script>
        window.renderAt = (t, api) => {
          const u = ${named ? 'api.progress(t,"move")' : 'api.progress(t,1,3)'};
          const box = {x: 100*u, y: 0, width: 10, height: 10};
          const crop = api.frame([box], {width: 100, height: 100}, 5);
          document.body.textContent = u + ":" + api.project(box, crop, {...crop,width:100,height:100}).x;
        };
      </script></body></html>`);
      await page.addScriptTag({ content: stageSource });
      await page.evaluate(n => window.__stage.mount(n ? {
        duration: 5, starts: [1], spoken: 3, beatMoments: ["move"]
      } : {duration: 5}), named);
      const positions = await page.evaluate(() => [0,2,3,5,2].map(t => {
        window.renderAt!(t);
        return document.body.textContent;
      }));
      assert.deepEqual(positions, ["0:20", "0.5:70", "1:120", "1:120", "0.5:70"]);
      await page.close();
    }
  } finally { await browser.close(); }
});
