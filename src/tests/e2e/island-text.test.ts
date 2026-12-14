import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { PRODUCT_ROOT } from "../../self-hash.js";
import { filmReading } from "../../film-review.js";
import { verifyDeliveryReport } from "../../delivery.js";
import { observePage } from "../../frame-observation.js";

const [major, minor] = process.versions.node.split(".").map(Number);
const reportAvailable = major > 24 || major === 24 && minor >= 18;

test("Report and its saved page reveal the same figures in order without giving the outcome away", {
  skip: reportAvailable ? false : "Report requires Node 24.18+",
}, async t => {
  const cwd = mkdtempSync(join(tmpdir(),"sc-model-"));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  const run = (...args:string[]) => execFileSync(process.execPath,[join(PRODUCT_ROOT,"dist/agentic-screencast.js"),...args],
    {cwd,encoding:"utf8",env:{...process.env,AGENTIC_SCREENCAST_HOME:join(cwd,"cache")}});
  const folder = join(cwd,"compare-cases");
  cpSync(join(PRODUCT_ROOT,"node_modules/agentic-report/extensions/compare-cases"),folder,{recursive:true});
  const { buildReport } = await import("agentic-report");
  await buildReport({input:join(folder,"capacity.md"),output:join(cwd,"saved.html")});
  writeFileSync(join(cwd,"story.md"),`# Private brief
lang: en
audio: false
frame: {"width":960,"height":900,"fps":5}

## live-secret · report
report: compare-cases/capacity.md
duration: 8
zoom: 1
spotFrom: none

## saved-secret · page
page: saved.html
duration: 8
transition: cut
zoom: 1
spotFrom: none
`);
  const result = JSON.parse(run("build","story.md","--out","demo.mp4"));
  const timeline = readFileSync(result.timeline,"utf8");
  const audience = readFileSync(result.audience,"utf8");
  assert.doesNotMatch(audience,/secret|compare-capacity|Private brief|data-measure|Start now with one/);
  const review = (...args:string[]) => run("review","demo.mp4",...args);
  assert.equal(review("--audience").trim(),audience.trim());
  for (const [id,start] of [["live-secret",0],["saved-secret",8]] as const) {
    type Entry = { channel:string; at:number; text:string };
    const entries:Entry[] = JSON.parse(review("--scene",id,"--json")).entries;
    const steps = entries.filter(row=>row.channel==="model");
    assert.deepEqual(steps.map(row=>row.at-start).map(n=>Number(n.toFixed(2))),[1.2,4,6.8]);
    assert.match(steps[0].text,/Running 1.*Running 3/);
    assert.doesNotMatch(steps[0].text,/3 slots|5 slots|Enqueue|Start now/);
    assert.match(steps[1].text,/1 \+ 2 = 3 slots.*3 \+ 2 = 5 slots/);
    assert.doesNotMatch(steps[1].text,/Enqueue|Start now/);
    assert.match(steps[2].text,/Start now 3 < 4.*Enqueue 5 > 4/);
    for(const step of steps) {
      assert.ok(timeline.includes(step.text));
      assert.ok(audience.includes(step.text));
    }
  }

  // A second, graphical model can have a persistent gap while the first one's result disappears.
  const data = JSON.parse(readFileSync(join(cwd,"demo.report.json"),"utf8"));
  const proof = await verifyDeliveryReport(join(cwd,"story.md"),join(cwd,"demo.mp4"),data);
  const frames = data.scenes[0].frameObservations;
  for (const [i,frame] of frames.entries()) {
    frame.islandGap = true;
    if (i > 0) delete frame.islandText;
  }
  for (const audienceOnly of [true,false]) {
    const reading = filmReading(data,proof,{events:[],levels:[],changes:[]},
      {scene:"live-secret",audience:audienceOnly});
    assert.deepEqual(reading.split("\n").filter(l=>l.includes(" gap | [")),[
      "0:01.20 gap | [no text sampled inside a visible model]",
      "0:04.00 gap | [model text no longer sampled]",
    ]);
  }
});

test("model text respects parent crop and scale, inner clipping, hidden states and unrelated frames", async t => {
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:640,height:360}});
  await page.addInitScript({content:readFileSync(join(PRODUCT_ROOT,"dist/browser/stage.js"),"utf8")});
  const body = `<style>body{margin:0}figure{margin:0;width:440px;height:110px;overflow:hidden;transform:scale(.5);transform-origin:top left}iframe{border:0;width:600px;height:240px}</style>
    <figure class="semantic-island" data-island-state="live"></figure>
    <iframe srcdoc="unrelated"></iframe>`;
  await page.goto("data:text/html,"+encodeURIComponent(body));
  await page.evaluate(async () => {
    window.__reportIslands = {async sample(){return {status:"ready"};}};
    const figure = document.querySelector("figure")!;
    const child = document.createElement("iframe");
    child.className = "semantic-island-frame";
    child.sandbox.add("allow-scripts");
    child.srcdoc = figure.dataset.islandDocument = '<body style="margin:0"><span>Left</span><span style="position:absolute;left:230px">Right</span>'
      + '<div style="opacity:0">Hidden</div><div style="position:absolute;top:130px">Below</div>'
      + '<div style="position:absolute;left:230px;top:35px;width:10px;overflow:hidden;white-space:nowrap">Cut away</div>'
      + '<script type="application/json">"Private"</script></body>';
    await new Promise<void>(resolve => {child.onload = ()=>resolve();figure.append(child);});
  });
  assert.equal((await observePage(page)).islandText,"Left Right");
  assert.equal((await observePage(page,{x:100,y:0,width:140,height:140})).islandText,"Right");
  assert.equal((await observePage(page,{x:480,y:0,width:100,height:140})).islandText,undefined);
  await page.evaluate(()=>{ document.querySelector("figure")!.style.opacity="0"; });
  assert.equal((await observePage(page)).islandText,undefined);
  await page.evaluate(()=>{document.querySelector("figure")!.style.opacity="1";});
  const empty = await observePage(page,{x:70,y:0,width:10,height:50});
  assert.equal(empty.islandGap,true);
  assert.equal(empty.islandText,undefined);
  const model = page.frameLocator(".semantic-island-frame").locator("html");
  await model.evaluate(root=>{ root.style.opacity = "0"; });
  assert.equal((await observePage(page)).islandText,undefined);
  await model.evaluate(root=>{
    root.style.opacity = "1";
    document.body.innerHTML = '<input type="password" value="DoNotRead"><textarea>Note</textarea>'
      + '<input type="number" autocomplete="one-time-code" value="8123" style="position:absolute;top:0;left:0">'
      + '<span style="position:absolute;top:70px;left:0">Shown</span>';
  });
  assert.equal((await observePage(page)).islandText,"Shown");
});

test("a calculator shows only displayed numbers and selected labels", {
  skip: reportAvailable ? false : "Report requires Node 24.18+",
}, async t=>{
  const cwd = mkdtempSync(join(tmpdir(),"sc-calculator-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  cpSync(join(PRODUCT_ROOT,"node_modules/agentic-report/extensions/slo-budget"),join(cwd,"budget"),{recursive:true});
  writeFileSync(join(cwd,"report.md"),`---
language: en
extensions: [budget/extension.yaml]
---

# Budget

:::island{name="slo-budget" hydrate="load" title="Availability"}
Static answer.
:::
`);
  const { buildReport } = await import("agentic-report");
  const file=join(cwd,"model.html");
  await buildReport({input:join(cwd,"report.md"),output:file});
  writeFileSync(join(cwd,"story.md"),`# Calculation
lang: en
audio: false
frame: {"width":1200,"height":920,"fps":5}

## price · page
page: model.html
duration: 3
zoom: 1
spotFrom: none
fade: none
`);
  const built = JSON.parse(execFileSync(process.execPath,[join(PRODUCT_ROOT,"dist/agentic-screencast.js"),
    "build","story.md","--out","demo.mp4"],{cwd,encoding:"utf8",env:{...process.env,AGENTIC_SCREENCAST_HOME:join(cwd,"cache")}}));
  const model = readFileSync(built.timeline,"utf8").split("\n").filter(l=>l.includes(" model | "));
  assert.equal(model.length,1);
  assert.match(model[0],/Availability target 99\.9% Window, days 30 Days of the window gone 12 Bad minutes so far 18/);
  assert.doesNotMatch(model[0],/99\.95%|99\.99%|Static answer/);
});
