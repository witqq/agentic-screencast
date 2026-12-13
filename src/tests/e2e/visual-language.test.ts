import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright";
import {generateFrom} from "../../generate.js";
import {craftRoute} from "../../craft.js";

test("the comparison shares one measure and holds its first subject while the next arrives",async()=>{
 const root=mkdtempSync(join(tmpdir(),"sc-surface-"));
 const browser=await chromium.launch();
 try{
 const source=join(root,"story.md");
 writeFileSync(source,`# Station
lang: en
voice: {"engine":"stub","cps":15}
frame: {"width":1280,"height":720,"fps":24,"scale":1}
captions: {"style":"subtitle","everywhere":true}
theme: {"preset":"noir","--ink":"#d5e0f0","--body":"#ffffff","--good":"#b9ffda","--card":"#334455","--radius-lg":"14px","--sc-traffic-1":"#123456","--code-gutter":"#234567"}

## compare · slides.compare
title: Time to the platform
left: Walk (plain) :: 12 min
right: Lift :: 6 min
at: 0.1 3

The same destination takes twelve minutes on foot.

The lift cuts the trip to six minutes.

## snippet · slides.code
title: Walking time
name: route.ts
code: |
  const time = walk + wait;
  return time;
highlight: 2

The time includes both the walk and the wait.
`);
 const out=generateFrom(source);
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.goto(pathToFileURL(out.pages.compare!).href);
 const measure=(t:number)=>page.evaluate(async time=>{
 await document.fonts.ready;
 window.renderAt!(time);
 const blocks=[...document.querySelectorAll(".col")];
 return blocks.map(el=>{const box=el.getBoundingClientRect();const body=el.querySelector("p")!;
 return {x:box.x,y:box.y,width:box.width,colour:getComputedStyle(body).color,size:parseFloat(getComputedStyle(body).fontSize),labelSize:parseFloat(getComputedStyle(el.querySelector("h2")!).fontSize),limit:innerHeight-parseFloat(getComputedStyle(document.body).paddingBottom),bottom:body.getBoundingClientRect().bottom,numbers:getComputedStyle(body).fontVariantNumeric,opacity:getComputedStyle(el.parentElement!).opacity}});
 },t);
 const first=await measure(2),last=await measure(6);
 const plain=await page.locator(".col.plain").evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).borderTopLeftRadius]);
 assert.deepEqual(plain,["rgb(51, 68, 85)","14px"]);
 assert.deepEqual(first[0],last[0]);
 assert.notEqual(first[1]!.opacity,last[1]!.opacity);
 assert.equal(last[0]!.size,last[1]!.size);
 assert.deepEqual(last.map(col=>col.colour),["rgb(255, 255, 255)","rgb(255, 255, 255)"]);
 assert.ok(last.every(col=>col.size>col.labelSize*1.5));
 assert.ok(Math.abs(last[0]!.width-last[1]!.width)<1);
 assert.ok(last.every(col=>col.limit < 640 && col.bottom<col.limit && col.numbers.includes("tabular-nums")));
 const pitch=JSON.parse(readFileSync(out.pitchFile,"utf8")) as {theme:unknown;scenes:{id:string;effects:unknown}[]};
 await page.addInitScript({content:readFileSync(new URL("../../browser/clock.js",import.meta.url),"utf8")});
 await page.addInitScript({content:readFileSync(new URL("../../browser/stage.js",import.meta.url),"utf8")});
 await page.goto(pathToFileURL(out.pages.snippet!).href);
 await page.evaluate(sc=>window.__stage.mount(sc),{theme:pitch.theme,effects:pitch.scenes.find(s=>s.id==="snippet")!.effects,duration:10,starts:[0],beats:1});
 const code=await page.evaluate(async()=>{
 await document.fonts.ready; window.__clock.seek(8);
 const node=document.querySelector(".ln:not(.hl) .src")!;
 const line=document.querySelector(".ln.hl")!;
 const button=document.querySelector(".code-bar i")!;
 return {buttonWidth:button.getBoundingClientRect().width,buttonColour:getComputedStyle(button).backgroundColor,gutter:getComputedStyle(line.querySelector(".no")!).color,opacity:getComputedStyle(node).opacity,highlight:getComputedStyle(line).boxShadow,
 limit:innerHeight-parseFloat(getComputedStyle(document.body).paddingBottom),bottom:line.getBoundingClientRect().bottom,size:parseFloat(getComputedStyle(node).fontSize)};
 });
 assert.deepEqual([code.buttonWidth>0,code.buttonColour,code.gutter],[true,"rgb(18, 52, 86)","rgb(35, 69, 103)"]);
 assert.equal(code.opacity,"1");
 assert.notEqual(code.highlight,"none");
 assert.ok(code.limit<640 && code.bottom<code.limit && code.size>=18);
 } finally {await browser.close();rmSync(root,{recursive:true,force:true});}
});
test("a silent poster and a custom model have different starting points",()=>{
 assert.match(craftRoute("немая афиша")?.decision??"",/silent/i);
 assert.match(craftRoute("своя графика")?.decision??"",/renderAt/);
});
