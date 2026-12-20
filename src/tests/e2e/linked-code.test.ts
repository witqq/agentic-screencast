import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { mountScenePage, seekScenePage } from "../../scene-browser.js";
import { DEFAULTS } from "../../render.js";
import { resolveTheme } from "../../theme.js";
import { sampleDirection } from "../../focus-check.js";
import { directionFailures } from "../../direction-check.js";

test("the call keeps its second kg when route opens and syntax spans survive a return",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  for(const width of [1280,1920]){
    const {page,context}=await mountScenePage(browser,{
      __src:process.cwd(),page:"example/pages/call.html",duration:8,theme:resolveTheme(undefined),
      starts:[],spoken:0,effects:{fade:{in:0,out:0}},
    },{...DEFAULTS,width,height:width*9/16,scale:1});
    try{
      const at=async(time:number)=>{
        await seekScenePage(page,time);
        return page.evaluate(t=>({
          sample:window.__scDirection!.observe(t),
          text:[...CSS.highlights.get("sc-linked")!].map(r=>r.toString()),
          rows:document.querySelectorAll("[data-sc-row]:not([hidden],[data-sc-folded])").length
        }),time);
      };
      assert.deepEqual((await at(1)).text,["route(kg)"]);
      const order=page.locator('[data-sc-object="order"]');
      for(const number of [9,99,999,8]){
        await order.evaluate((panel,n)=>{
          panel.querySelectorAll<HTMLElement>("[data-sc-row]").forEach((row,i)=>row.dataset.scRow=String(n+i));
          panel.style.setProperty("--space-s",n===9?"initial":"");
        },number);
        await at(1);
        const left=await order.evaluate(panel=>[...panel.querySelectorAll("[data-sc-row]")].map(row=>{
          const range=document.createRange();
          range.selectNodeContents(row.firstChild!);
          return range.getBoundingClientRect().left;
        }));
        assert.equal(left[0],left[1]);
      }
      const fn=page.locator("section i").nth(1);
      for(const css of ["display:none","opacity:0","visibility:hidden","font-size:4px"]){
        await fn.evaluate((node,value)=>node.style.cssText=value,css);
        await assert.rejects(at(1),/invisible expression|unreadable expression/);
        await fn.evaluate(node=>node.removeAttribute("style"));
        assert.deepEqual((await at(1)).text,["route(kg)"]);
      }
      const first=await at(2.5);
      assert.deepEqual(first.text,["kg","weight"]);
      assert.deepEqual(first.sample.listings,["order/call[14,16)","router/arg[15,21)"]);
      assert.deepEqual((await at(5)).text,["kg","weight <= 10"]);
      assert.equal((await at(7)).rows,3);
      const label=page.locator("[data-sc-connector] span");
      const end=await label.boundingBox();
      await at(6);
      const start=await label.boundingBox();
      assert.ok(start && end && end.x<start.x);
      await page.evaluate("phases[3].link.value='A long label exceeding the available space'");
      await assert.rejects(at(6),/no room to move/);
      await page.evaluate("phases[3].link.value='standard'");
      assert.deepEqual(await at(2.5),first);
      assert.equal(await page.locator("section i").count(),3);
      const samples=await sampleDirection(page,8,25);
      assert.equal(samples.length,12);
      assert.equal(directionFailures(samples,samples.map(s=>({frame:Math.round(s.time*25),direction:{...s,listings:[]}})),25).length,12);
      await at(3);
      await assert.rejects(page.evaluate(()=>{
        const range=[...CSS.highlights.get("sc-linked")!][0] as Range;
        const text=document.querySelector('[data-sc-object="call"]')!.childNodes[1]!;
        range.setStart(text,1);
        range.setEnd(text,3);
        window.__scDirection!.observe(3);
      }),/stale highlight/);
      await at(3);
      await assert.rejects(page.evaluate(()=>{
        CSS.highlights.delete("sc-linked");
        window.__scDirection!.observe(3);
      }),/stale highlight/);
      await at(2.5);
      await assert.rejects(page.evaluate(()=>{
        const extra=document.createRange();
        extra.selectNodeContents(document.querySelector('[data-sc-object="result"]')!);
        CSS.highlights.get("sc-linked")!.add(extra);
        window.__scDirection!.observe(2.5);
      }),/stale highlight/);
      const result=page.locator('[data-sc-object="result"]');
      await result.evaluate(el=>el.dataset.scShow="back");
      for(const [time,visible] of [[2.5,false],[7,true],[2.5,false]] as const){
        await at(time);
        assert.equal(await result.isVisible(),visible);
      }
      await result.evaluate(el=>el.dataset.scShow="ask");
      await assert.rejects(at(7),/unavailable line/);
      await page.evaluate("phases[1].listings.order.occurrence=undefined");
      await assert.rejects(at(3),/ambiguous expression/);
      await page.evaluate("phases[1].listings.order.occurrence=3");
      await assert.rejects(at(3),/missing expression/);
      await page.evaluate("phases[1].listings.order.occurrence=2");
      await page.evaluate("phases[1].listings.order.expression=[]");
      await assert.rejects(at(3),/invalid listing cue/);
      await page.evaluate("phases[1].listings.order.expression='kg'");
      await page.locator("section").first().evaluate(n=>n.style.transform="scale(.25)");
      await assert.rejects(at(3),/unreadable expression/);
    }finally{await context.close();}
  }
});
