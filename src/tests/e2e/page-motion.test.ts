import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";
import { sampleObjects } from "../../scene-browser.js";

const stage = readFileSync(new URL("../../browser/stage.js", import.meta.url), "utf8");

test("a late title extends the display without moving a page action or its focus off the event clock", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const parallel of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.setContent(`<!doctype html><html data-sc-page><body>
      <div style="position:absolute;left:25px" id="source">Start</div>
      <div style="position:absolute;left:335px" id="end" data-at="50%" data-type="title">Done</div>
      <script>window.renderAt = (t, timeline) => { document.title = String(timeline.duration) }</script>
    </body></html>`);
    await page.addScriptTag({ content: stage });
    await page.evaluate(withEvents => window.__stage.mount({
      duration: 12.625,
      ...(withEvents ? { contentDuration: 10, events: [{ id: "show", start: 0, end: 10 }] } : {}),
      focus: [{ sel: "#source", at: 0 }, { sel: "#end", at: "50%" }],
      effects: { spot: { from: "50%" }, fade: { in: 0, out: .5 } },
      overlay: { titles: [{ text: "Hi", at: 9, hold: 3 }] },
    }), parallel);
    const read = (at: number) => page.evaluate(second => {
      window.renderAt!(second);
      const spot = document.querySelector<HTMLElement>("#__spot")!;
      return {
        words: window.__stage.visibleText().replace(/\s+/g, ""),
        right: spot.getBoundingClientRect().left > innerWidth / 2,
        lit: Number(getComputedStyle(spot).opacity) > 0,
        fade: Number(getComputedStyle(document.querySelector("#__fade")!).opacity),
        duration: Number(document.title),
      };
    }, at);
    const half = parallel ? 5 : 6.3125;
    assert.equal((await read(half - .01)).lit, false);
    const action = await read(half + .25);
    assert.deepEqual(action, { words: "StartDone", right: true, lit: true, fade: 0, duration: 12.625 });
    const hold = await read(10.5);
    assert.match(hold.words, /Hi/);
    assert.equal(hold.fade, 0);
    assert.equal((await read(12.375)).fade, .5);
    assert.deepEqual(await read(half + .25), action);
    await page.close();
  }
});

test("one cropped, masked prop stays on its DOM counterpart through zoom, contact and reverse seek", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
  await page.setContent(`<!DOCTYPE html><html data-sc-page><body style="margin:0">
    <canvas width="400" height="200" style="display:block;width:800px;height:400px"></canvas>
    <div id="prop" data-at="@pass" style="position:absolute;left:0;top:0;width:12px;height:12px"></div>
    <script>
      const sheet = document.createElement("canvas"), art = sheet.getContext("2d");
      art.fillStyle = "red"; art.fillRect(0, 0, 10, 12);
      art.fillStyle = "blue"; art.fillRect(12, 2, 8, 8);
      const library = { ball: {image:sheet, crop:[10,0,12,12], pivot:{x:6,y:6},
        mask:"M0 0 H6 V12 H0 Z", anchors:{edge:{x:2,y:6}}} };
      const ctx = document.querySelector("canvas").getContext("2d");
      window.renderAt = (time, api) => {
        const source = api.phase(time,[{id:"still",at:0,rate:0,state:"paused"}]).source;
        const to = api.anchor({x:290,y:100,mirror:true},{x:20,y:0});
        const point = api.transfer(time, "pass", {x:130,y:100}, to, {arc:20});
        const prop = api.pose(library.ball, {...point, mirror:true});
        const plane = api.camera(time, [[0,.5,.5,1],[3,.5,.5,1.25]], ctx.canvas);
        const node = document.querySelector("#prop");
        const centre = api.anchor(plane,point);
        api.place(node,{...prop,x:2*centre.x,y:2*centre.y,scale:2*plane.scale});
        node.dataset.owner = point.owner;
        node.dataset.source = source;
        ctx.clearRect(0,0,400,200);
        api.layer(ctx,plane,()=>{
          api.draw(ctx,prop);
          api.track("prop",api.bounds(prop,{x:0,y:0,width:12,height:12}),ctx);
          if (api.active(time).length) api.track("during",{x:0,y:0,width:4,height:4},ctx);
        });
        api.light(ctx,{x:10,y:10,radius:8,color:"red"});
      }
    </script></body></html>`);
  await page.addScriptTag({ content: stage });
  await page.evaluate(() => window.__stage.mount({
    duration: 4, events: [{ id: "pass", start: 1, end: 3 }],
    overlay: { camera: [{ area: [.4, .4, .2, .2], at: 1.5, move: .5, hold: .5, scale: 1.2 }] },
  }));
  const at = (time: number) => page.evaluate(second => {
    window.renderAt!(second);
    const node = document.querySelector<HTMLElement>("#prop")!;
    const { x, y, width, height } = node.getBoundingClientRect();
    const ctx = document.querySelector("canvas")!.getContext("2d")!;
    const pixels = ctx.getImageData(0, 0, 400, 200).data;
    const blue = Array.from({ length: 400 * 200 }, (_, i) => i)
      .filter(i => pixels[4 * i + 2] === 255 && pixels[4 * i + 3] > 0);
    return {
      rect: { x, y, width, height }, reported: window.__scObjects?.map(({id, box}) => ({id, ...box})),
      at: node.dataset.at, source: node.dataset.source, owner: node.dataset.owner,
      left: Math.min(...blue.map(i => i % 400)), right: Math.max(...blue.map(i => i % 400)),
      lit: pixels[4 * 4010], image: ctx.canvas.toDataURL(),
    };
  }, time);
  const middle = await at(2);
  assert.equal(middle.at, "1");
  assert.equal(middle.source, "0");
  assert.equal(middle.owner, "flight");
  assert.equal(middle.lit, 255);
  assert.equal(middle.left, 200);
  assert.ok(middle.right <= 205);
  assert.ok(middle.reported?.some(o => o.id === "during"));
  const caught = await at(3);
  assert.equal(caught.owner, "to");
  assert.equal(caught.reported?.some(o => o.id === "during"), false);
  const held = await at(.5);
  assert.equal(held.owner, "from");
  for (const { rect, reported } of [held, middle, caught]) {
    const props = reported!.filter(o => o.id === "prop");
    assert.equal(props.length, 1);
    for (const axis of ["x", "y", "width", "height"] as const)
      assert.ok(Math.abs(rect[axis] - props[0]![axis]) < .01, axis);
  }
  assert.deepEqual(await at(2), middle);
});

test("grouped captions use their own intervals and overlapping lines retain independent karaoke clocks", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent("<!DOCTYPE html><html><body></body></html>");
  await page.addScriptTag({ content: stage });
  await page.evaluate(() => window.__stage.mount({
    duration: 5, captionStyle: "karaoke", captionEverywhere: true,
    starts: [1], spoken: 3, beatTexts: ["One Two"],
    events: [
      { id: "a", start: 1, end: 1.6, caption: { start: 1.5, end: 4, text: "Red Sun" } },
      { id: "b", start: 1.6, end: 3, text: "Sun" },
      { id: "secret", start: 1, end: 5, text: "Unlisted" },
    ],
  }));
  const read = (time: number) => page.evaluate(second => {
    window.renderAt!(second);
    const sub = document.querySelector<HTMLElement>("#__sub")!;
    if (!sub.checkVisibility()) return [];
    return [...sub.querySelectorAll(".__line")].map(line =>
      [line.textContent?.trim(), line.querySelector(".__now")?.textContent?.trim()]);
  }, time);
  assert.deepEqual(await read(1.4), [["One Two", "One"]]);
  const overlap = await read(2.25);
  assert.deepEqual(overlap, [["One Two", "Two"], ["Red Sun", "Red"]]);
  assert.deepEqual(await read(3.5), [["Red Sun", "Sun"]]);
  assert.deepEqual(await read(4), []);
  assert.deepEqual(await read(2.25), overlap);
});

test("a video with no narration paints its event on the screen layer only, respecting caption controls", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const read = async (style: string, part: string, from: number, everywhere = false) => {
    const page = await browser.newPage();
    try {
      await page.addScriptTag({ content: stage });
      return await page.evaluate(options => {
        window.__stage.mount({
          duration: 3, __overlayOnly: true, __layerPart: options.part, captionStyle: options.style,
          captionEverywhere: options.everywhere, effects: { caption: { from: options.from } },
          events: [{ id: "intro", start: .4, end: 1.1, caption: { start: .4, end: 1.1, text: "Entrance" } }],
        });
        return [.4, 1.1, .4].map(second => {
          window.renderAt!(second);
          return window.__stage.visibleText();
        });
      }, { style, part, from, everywhere });
    } finally { await page.close(); }
  };
  assert.deepEqual(await read("bar", "screen", .9), ["Entrance", "", "Entrance"]);
  assert.deepEqual(await read("bar", "scene", .9), ["", "", ""]);
  assert.deepEqual(await read("none", "screen", 0, true), ["", "", ""]);
  assert.deepEqual(await read("subtitle", "screen", 9999), ["", "", ""]);
  assert.deepEqual(await read("subtitle", "screen", 9999, true), ["Entrance", "", "Entrance"]);
});

test("an explicit break in a shared caption keeps both rows on one clock and reaches the strip intact", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const text = "Спаси…\n…бо.";
  for (const style of ["subtitle", "karaoke"]) {
    const page = await browser.newPage();
    await page.addScriptTag({ content: stage });
    await page.evaluate(({ style, text }) => window.__stage.mount({
      duration: 4, captionStyle: style, captionEverywhere: true, events: [
        { id: "first", start: 1, end: 2, caption: { start: 1, end: 3, text } },
        { id: "second", start: 2, end: 3 },
      ],
    }), { style, text });
    const read = (time: number) => page.evaluate(at => {
      window.renderAt!(at);
      const sub = document.querySelector<HTMLElement>("#__sub")!;
      return {
        text: sub.innerText,
        tops: [...sub.querySelectorAll(".__word")].map(word => word.getBoundingClientRect().top),
        current: [...sub.querySelectorAll(".__now")].map(word => word.textContent!.trim()),
      };
    }, time);
    const first = await read(1.25);
    assert.equal(first.text, text);
    assert.ok(first.tops[0] < first.tops[1]);
    assert.deepEqual(first.current, style === "karaoke" ? ["Спаси…"] : []);
    const second = await read(2.75);
    assert.deepEqual(second.current, style === "karaoke" ? ["…бо."] : []);
    const boxes = await page.evaluate(sampleObjects, { left: 0, scale: 1 });
    assert.deepEqual(boxes.filter(box => box.kind === "caption").map(box => box.text), [text]);
    assert.deepEqual(await read(1.25), first);
    await page.close();
  }
});
