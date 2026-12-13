import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";
import { observeSubject } from "../../capture.js";
import { seekScenePage } from "../../scene-browser.js";

test("subject observations distinguish host geometry, declared boxes and unavailable evidence", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<section data-composition-id="map"><div data-scene-target="gate" style="position:absolute;left:100px;top:10px;width:50px;height:20px"></div></section><figure style="height:100px;margin:0" data-island-name="map" data-island-document="stub"></figure>');
    const crop = {x:110,y:10,width:100,height:100};
    const output = {x:0,y:0,width:200,height:200};
    const request = {target:"gate",t:3,crop,output};
    const island = {island:"map",...request};
    assert.deepEqual(await observeSubject(page,{composition:"map",...request}),
      {status:"measured-dom",rect:{x:0,y:0,width:80,height:40}});
    assert.deepEqual(await observeSubject(page,island),{status:"unsupported"});
    await page.evaluate(() => {
      Object.assign(window, {
        __clock:{seek(t:number){document.body.dataset.time=String(t);},now:()=>3000},
        __stage:{scene:{},moments:()=>[{name:"a",start:2,end:4}]},
      });
      window.__reportIslands = {async sample(figure,r) {
        if (r.moments?.[0]?.start !== 2) throw Error("No time binding");
        if (!r.target) {
          await Promise.resolve();
          figure.dataset.ack=String(r.t);
          return {status:"ready"};
        }
        return {status:"box",rect:{x:10,y:0,width:10,height:10},
          viewport:{x:0,y:0,width:100,height:100},frame:{x:100,y:10,width:200,height:200}};
      }};
    });
    await seekScenePage(page,3);
    assert.equal(await page.locator("figure").getAttribute("data-ack"),"3");
    assert.deepEqual(await observeSubject(page,island),{status:"reported-geometry",rect:{x:20,y:0,width:40,height:40}});
    assert.deepEqual(await observeSubject(page,{...island,t:4}),{status:"stale"});
    assert.deepEqual(await observeSubject(page,{...island,crop:{...crop,x:160}}),{status:"outside"});
    await page.evaluate(() => {window.__reportIslands={async sample(){window.__clock.now=()=>5000;return {status:"missing"};}};});
    assert.deepEqual(await observeSubject(page,island),{status:"stale"});
    await page.evaluate(() => {window.__clock.now=()=>3000;window.__reportIslands={async sample(){return {status:"failed"};}};});
    // A broken model must only block frames in which the viewer can see it.
    const model = page.locator("figure");
    for (const style of ["display:none", "opacity:0", "visibility:hidden", "transform:translateY(200vh)", "height:0"]) {
      await model.evaluate((node, css) => node.style.cssText = "height:100px;" + css, style);
      assert.equal(await seekScenePage(page,3),true);
      assert.equal((await observeSubject(page,island)).status, style.startsWith("transform") ? "outside" : "hidden");
    }
    await model.evaluate(node => {
      node.style.cssText = "height:100px;margin:0";
      const clip = document.createElement("div");
      clip.style.cssText = "height:0;overflow:hidden";
      node.replaceWith(clip);
      clip.append(node);
    });
    assert.equal(await seekScenePage(page,3),true);
    assert.deepEqual(await observeSubject(page,island),{status:"hidden"});
    await model.evaluate(node => node.parentElement!.style.height = "100px");
    await assert.rejects(seekScenePage(page,3),/Island map at 3s: failed/);
    await page.evaluate(()=>Object.assign(window.__stage.scene!,{__compositionFrame:true,target:"[data-composition-id]"}));
    assert.equal(await seekScenePage(page,3),true);
    assert.deepEqual(await observeSubject(page,island),{status:"outside"});
    await page.evaluate(()=>{
      const inside=document.querySelector("figure")!.cloneNode(true) as HTMLElement;
      document.querySelector("section")!.append(inside);
      window.__reportIslands={async sample(n){return {status:n===inside?"missing":"failed"};}};
    });
    assert.deepEqual(await observeSubject(page,island),{status:"missing"});
    await page.evaluate(()=>document.querySelector("section")!.append(document.querySelector("figure")!.cloneNode(true)));
    assert.deepEqual(await observeSubject(page,island),{status:"ambiguous"});
  } finally { await browser.close(); }
});

test("nested model draw passes use one timestamp and ordinary frames retain clock control", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addInitScript({content:readFileSync(new URL("../../browser/clock.js", import.meta.url),"utf8")});
    await page.goto("data:text/html,"+encodeURIComponent('<iframe class="semantic-island-frame" sandbox="allow-scripts" srcdoc="<p>ready</p>"></iframe>'));
    await seekScenePage(page,2);
    const child=page.frames()[1]!;
    assert.equal(await child.evaluate(()=>performance.now()),2000);
    const stamps = await child.evaluate(async()=>{
      const values:number[]=[];
      const clock = window.__clock as typeof window.__clock & {settle(render:()=>unknown):Promise<void>};
      await clock.settle(async()=>{
        await document.fonts.ready;
        values.push(await new Promise<number>(done=>requestAnimationFrame(done)));
        values.push(await new Promise<number>(done=>requestAnimationFrame(done)));
      });
      return values;
    });
    assert.deepEqual(stamps,[2000,2000]);
  } finally { await browser.close(); }
});
