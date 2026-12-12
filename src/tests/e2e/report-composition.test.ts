import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { reviewCompositions } from "../../provider/report.js";
import { resolveSpeechAnchor, REPORT_COMPOSITION_BRIDGE } from "../../report-composition.js";
const HERE=dirname(fileURLToPath(import.meta.url));
test("report cues bind to measured speech, remount cleanly, reject absent beats and leave ordinary pages alone",async()=>{
 const browser=await chromium.launch();
 try {
  const page=await browser.newPage();
  await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/clock.js"),"utf8")});
  await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/stage.js"),"utf8")+"\n"+REPORT_COMPOSITION_BRIDGE});
  await page.goto('about:blank');
  const result=await page.evaluate(()=>{
   const host=window as unknown as {__stage:{mount(s:unknown):void};__reportComposition?:{anchors():string[];bind(f:(a:string)=>number):void}};
   host.__stage.mount({duration:20,starts:[0,7,13],beats:3});
   const times:number[][]=[];
   host.__reportComposition={anchors:()=>['b2','b3.end','b2+0.2'],bind:f=>times.push(['b2','b3.end','b2+0.2'].map(f))};
   host.__stage.mount({duration:20,spoken:18,starts:[0,7,13],beats:3});
   host.__stage.mount({duration:16,spoken:14,starts:[0,4,9],beats:3});
   let error='';try{host.__stage.mount({duration:4,starts:[0],beats:1});}catch(e){error=String(e);}
   document.body.innerHTML='<div data-scene-target="sender">send(id)</div><div data-scene-target="receiver">receive(id)</div>';
   const stage = host.__stage as {mount(s:unknown):void;renderAt(t:number):void};
   delete host.__reportComposition;
   stage.mount({duration:3,starts:[0,1,2],spoken:2.8,beats:3,beatMoments:["call","receive",null],beatFocus:[
    {target:"sender",expression:"send(id)"},{target:"receiver",expression:"receive(id)"},null]});
   const states=[0.5,1.5,2.4,0.5].map(t=>{
    stage.renderAt(t);
    return [document.documentElement.dataset.scMoment ?? null,document.querySelector<HTMLElement>("[data-sc-beat-focus]")?.dataset.sceneTarget ?? null,
      CSS.highlights.get("sc-beat-focus")?.values().next().value?.toString() ?? null];
   });
   return {times,error,states};
  });
  assert.deepEqual(result.times,[[7,18,7.2],[4,14,4.2]]);
  assert.deepEqual(result.states,[["call","sender","send(id)"],["receive","receiver","receive(id)"],[null,null,null],["call","sender","send(id)"]]);
  assert.match(result.error,/speech beat this scene does not have/u);
 } finally {await browser.close();}
});

test("a selected composition frames its whole stage and excludes surrounding report prose", async () => {
 const browser=await chromium.launch();
 try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/clock.js"),"utf8")});
  await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/stage.js"),"utf8")+"\n"+REPORT_COMPOSITION_BRIDGE});
  await page.goto('about:blank');
  const result=await page.evaluate(()=>{
   document.body.innerHTML='<h1 id="chrome" style="height:1600px">Page introduction</h1><section id="picture" data-semantic="composition" style="width:1000px;height:450px;margin:30px"><div style="height:100%">All named objects</div></section><p>Source links and attribution</p>';
   const host=window as unknown as {__stage:{mount(s:unknown):void;renderAt(t:number):void};__reportComposition:{anchors():string[];bind(f:(a:string)=>number):void}};
   host.__reportComposition={anchors:()=>[],bind:()=>{}};
   host.__stage.mount({target:'#picture',duration:8,effects:{zoom:{scale:1}}});host.__stage.renderAt(0);
   const node=document.querySelector('#picture')!;const r=node.getBoundingClientRect();
   const parent=node.closest<HTMLElement>('#__zoom') ?? node.parentElement!;
   const child=node.querySelector<HTMLElement>('div')!;
   child.style.transform='translateX(150px)';host.__stage.renderAt(2);
   const moved=child.getBoundingClientRect();
   host.__stage.renderAt(0);const restored=node.getBoundingClientRect();
   return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,clip:getComputedStyle(parent).clipPath,movedRight:moved.right,restoredTop:restored.top,restoredBottom:restored.bottom};
  });
  assert.ok(result.left>=0 && result.right<=1280 && result.top>=0 && result.bottom<650);
  assert.ok(result.width>1100);assert.notEqual(result.clip,'none');
  assert.ok(result.movedRight<=1280, 'a moving object remains inside the shot');
  assert.ok(result.restoredTop>=0 && result.restoredBottom<650, 'a later composition stays fully in frame after scrolling and backward seeking');
 } finally {await browser.close();}
});


test("a real multi-stage report binds only the selected composition and excludes sibling content in both frame shapes", async () => {
 const { buildReport, getSourceContract } = await import("agentic-report");
 assert.ok("composition" in getSourceContract().directives, "The pinned Report compiler must expose composition directives.");
 const dir = mkdtempSync(join(tmpdir(), "sc-report-scope-"));
 const input = join(dir, "report.md"), output = join(dir, "report.html");
 const section = (id: string, beat: string): string => `::::composition{id="${id}" title="${id}" kind="pipeline"}
:::object{id="value" title="${id} stable owner"}
${id} original
:::
::cue{at="${beat}" action="replace" target="value" value="${id} changed"}
::::`;
 writeFileSync(input, `---\ntitle: Selected stage\nlayout: dashboard\ntheme: midnight\nscheme: dark\nmotion: expressive\ntopbar: false\n---\n${section("neighbor", "b6")}\n${section("selected", "b2@handoff")}\n${section("after", "b5")}`);
 await buildReport({ input, output });
 for (const target of ['[data-composition-id="selected"]','[data-composition-id=selected]','[data-composition-id=selected] [data-composition-content]']) {
  const overview=await reviewCompositions(dir,{report:"report.md",target});
  assert.deepEqual(overview.map(c=>c.id),["selected"]);
  assert.deepEqual(overview[0]!.cues.map(c=>c.at),["b2@handoff"]);
 }
 assert.throws(()=>resolveSpeechAnchor("b2.end@typo",[null,"handoff"],2),/Missing or ambiguous/);
 await assert.rejects(reviewCompositions(dir, { report: "report.md", target: "[data-composition-id=missing]" }),
  /Report camera target is missing/u);

 const browser = await chromium.launch();
 try {
  for (const viewport of [{width:1280,height:720},{width:720,height:1280}]) {
   const page = await browser.newPage({viewport});
   await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/clock.js"),"utf8")});
   await page.addInitScript({content:readFileSync(resolve(HERE,"../../browser/stage.js"),"utf8")+"\n"+REPORT_COMPOSITION_BRIDGE});
   await page.goto(pathToFileURL(output).href);
   await page.evaluate(() => document.fonts.ready);
   await page.waitForFunction(() => (window as unknown as {__reportComposition?:unknown}).__reportComposition !== undefined);
   const seen = await page.evaluate(() => {
    const host = window as unknown as {__stage:{mount(s:unknown):void;renderAt(t:number):void};__clock:{seek(t:number):void};__reportComposition:{anchors(id?:string):string[]}};
    const selected = '[data-composition-id="selected"]';
    host.__stage.mount({target:selected,duration:12,starts:[0,2,7],beatMoments:["origin",null,"handoff"],spoken:11,beats:3,effects:{zoom:{scale:1},spot:{from:999,to:999}}});
    const frame = (t:number) => { host.__clock.seek(t); host.__stage.renderAt(t); return document.querySelector(`${selected} [data-composition-content]`)?.textContent?.trim(); };
    const before = frame(6), after = frame(8), back = frame(6);
    const rect = document.querySelector(selected)!.getBoundingClientRect();
    const siblingsHit = [[1,1],[innerWidth/2,1],[innerWidth-1,1],[1,innerHeight/2],[innerWidth-1,innerHeight/2],[1,innerHeight-1],[innerWidth/2,innerHeight-1],[innerWidth-1,innerHeight-1]]
      .some(([x,y]) => document.elementsFromPoint(x!,y!).some((n) => n.closest('[data-composition-id="neighbor"], [data-composition-id="after"]')));
    return {before,after,back,anchors:host.__reportComposition.anchors("selected"),all:host.__reportComposition.anchors(),rect:{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom},siblingsHit};
   });
   assert.deepEqual([seen.before,seen.after,seen.back], ["selected original","selected changed","selected original"]);
   assert.deepEqual(seen.anchors,["b2@handoff"]);
   assert.ok(seen.all.includes("b6"));
   assert.ok(seen.rect.left>=0 && seen.rect.top>=0 && seen.rect.right<=viewport.width && seen.rect.bottom<=viewport.height*.9,JSON.stringify(seen.rect));
   assert.equal(seen.siblingsHit,false,"clipped siblings cannot occupy the filmed margin");
   await page.close();
  }
  writeFileSync(join(dir, "page.html"), '<h1>Other scene</h1>');
  const story = `# Diagnose the scene camera
lang: en
voice: {"engine":"stub","cps":20}

## report · report
report: report.md
target: h1)
focusRoot: body
zoom: 1
spotFrom: 999s

@focus value
Explain the structure.

## other · page
page: page.html
target: h1
focusRoot: .absent
mustRead: h1
zoom: 1
spotFrom: 999s

@focus value
Explain the next structure.
`;
  const cli = resolve(HERE, "../../agentic-screencast.js");
  const home = join(dir, "cache");
  const cases = [
   ["h1)", { reason: "camera-target-invalid", target: "h1)" }],
   ["[data-composition-id=missing]", { reason: "camera-target-missing", target: "[data-composition-id=missing]" }],
   ["[data-composition-id=neighbor]", {
    reason: "report-timing-invalid", detail: "Report cue b6 names a speech beat this scene does not have.",
   }],
  ] as const;
  for (const [target, issue] of cases) {
   writeFileSync(join(dir, "story.md"), story.replace("target: h1)", "target: " + target));
   for (const [command, code, flags] of [["check", 1, []], ["build", 2, ["--summary", "--out", "never.mp4"]]] as const) {
    const run = spawnSync(process.execPath, [cli, command, "--source", "story.md", ...flags], {
     cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: home },
    });
    assert.equal(run.status, code, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.deepEqual(report.sceneIssues, [{ scene: "report", ...issue }]);
    assert.deepEqual(report.focus.map((row: { scene: string; status: string }) =>
     [row.scene, row.status]), [["report", "deferred"], ["other", "failed"]]);
    assert.equal(report.focus[1].reason, "focus-root-missing");
   }
  }
 } finally { await browser.close(); rmSync(dir,{recursive:true,force:true}); }
});
