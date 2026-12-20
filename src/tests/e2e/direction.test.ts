import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import type { createPageTimeline } from "../../page.js";

test("linked scene rewinds a transfer and detects contradictory or moving objects",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  // Exercise the standalone module with its actual imports, without opening a listener.
  await page.route("**", route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/linked.html")return route.fulfill({path:"example/pages/linked.html"});
    if(/^\/[\w-]+\.js$/.test(path))return route.fulfill({path:"dist"+path});
    return route.abort();
  });
  await page.goto("https://example.invalid/linked.html");
  await page.addStyleTag({content:":root{--sc-card-bg:Canvas;--sc-card-ink:CanvasText;--sc-card-accent:Highlight}"});
  await page.evaluate("import('/page.js').then(module=>{window.api=module.createPageTimeline(8)})");
  const seek=(at:number)=>page.evaluate((time)=>{
    const host=window as unknown as {api:ReturnType<typeof createPageTimeline>};
    (window as unknown as {renderAt:(at:number,api:typeof host.api)=>void}).renderAt(time,host.api);
    const seen=window.__scDirection!.observe(time);
    return {seen,label:document.querySelector("output")!.textContent,link:document.querySelector("[data-sc-connector]")?.textContent};
  },at);
  const before=await seek(1);
  const witness = await page.evaluate(()=>{
    const api=(window as unknown as {api:ReturnType<typeof createPageTimeline>}).api;
    const steps=[
      {at:0,id:"intro",state:"A",views:{order:{x:0,y:0,scale:1}}},
      {at:2,id:"move",state:"B",views:{order:{x:30,y:0,scale:1.05,move:1}},
        focus:"order",keep:["router"],read:1,link:{from:"order",to:"router",duration:1,value:"10"}},
      {at:5,id:"stop",state:"C"}
    ];
    return [0,2.5,4,5,2.5].map(t=>{
      api.direct(t,steps,({state})=>{document.querySelector("output")!.textContent=state;});
      window.__scDirection!.observe(t);
      return [document.querySelector("article")!.getBoundingClientRect().x,
        document.querySelectorAll("article")[1]!.getBoundingClientRect().x,
        document.querySelector<HTMLElement>("[data-sc-connector] span")?.style.left,
        document.querySelector("output")!.textContent];
    });
  });
  assert.deepEqual(witness[1],witness[4]);
  assert.equal(witness[1]![3],"B");
  assert.notEqual(witness[1]![0],witness[2]![0]);
  assert.equal(witness[1]![1],witness[2]![1]);
  assert.notEqual(witness[1]![2],witness[2]![2]);
  assert.deepEqual(witness[0]!.slice(0,3),witness[3]!.slice(0,3));
  const first=await seek(2.5);
  assert.equal(first.link,"10 kg");
  const line=page.locator("[data-sc-connector] div");
  assert.ok(await line.evaluate(el=>el instanceof HTMLElement&&el.offsetHeight>0));
  await page.evaluate(()=>document.documentElement.style.setProperty("--rule-size","7px"));
  await seek(2.5);
  assert.equal(await line.evaluate(el=>el instanceof HTMLElement&&el.offsetHeight),7);
  await page.evaluate(()=>document.documentElement.style.removeProperty("--rule-size"));
  await seek(2.5);
  assert.equal(await page.evaluate(()=>{
    const main=document.querySelector("main")!;
    const label=document.querySelector<HTMLElement>("[data-sc-connector] span")!;
    main.style.cssText="position:relative;z-index:1;background:Canvas";
    label.style.pointerEvents="auto";
    const b=label.getBoundingClientRect();
    const top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
    main.removeAttribute("style");
    label.style.removeProperty("pointer-events");
    return top===label;
  }),true);
  assert.equal((await seek(3.5)).seen.source,2);
  assert.equal((await seek(6)).link,"standard");
  assert.deepEqual(await seek(2.5),first);
  assert.deepEqual(await seek(1),before);
  await page.locator("h1").evaluate(n=>n.style.transform="translateX(1px)");
  await assert.rejects(seek(1.5),/unexpected motion/);
  await page.locator("h1").evaluate(n=>n.removeAttribute("style"));
  await page.locator("output").evaluate(n=>n.dataset.scAttention="active");
  await assert.rejects(seek(2.1),/conflicting attention/);
  await page.locator("output").evaluate(n=>n.removeAttribute("data-sc-attention"));
  await seek(2.1);
  await assert.rejects(page.evaluate(()=>{
    document.querySelector("output")!.dataset.scState="return";
    window.__scDirection!.observe(2.1);
  }),/state mismatch/);
  await page.locator("article").first().evaluate(n=>n.style.visibility="hidden");
  await assert.rejects(seek(2.1),/unavailable/);
});

import { mountScenePage, seekScenePage } from "../../scene-browser.js";
import { DEFAULTS } from "../../render.js";
import { resolveTheme } from "../../theme.js";
import { sampleDirection } from "../../focus-check.js";

test("a phase must own a displayed frame, including computed boundaries",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const {page}=await mountScenePage(browser,{
    __src:process.cwd(),page:"example/pages/linked.html",duration:8,theme:resolveTheme(undefined),
    starts:[],spoken:0,effects:{fade:{in:0,out:0}},
  },{...DEFAULTS,width:1280,height:720,scale:1});
  await page.evaluate("phases[1]={id:'short',state:'ok',at:.3};phases[2].at=.4");
  const valid=await sampleDirection(page,8,10);
  assert.equal(valid.find(s=>s.id==="short")?.time,.3);
  await page.evaluate("phases[1].at=.1+.2");
  await assert.rejects(sampleDirection(page,8,10),/shorter than a frame/);
});

test("the camera updates before the transfer is pinned, and observations require both",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  for(const width of [1280,1920]){
    const {page,context}=await mountScenePage(browser,{
      __src:process.cwd(),page:"example/pages/linked.html",duration:8,theme:resolveTheme(undefined),
      starts:[],spoken:0,effects:{fade:{in:0,out:0}},
      overlay:{camera:[{at:2.1,move:.5,hold:1.75,return:.4,target:"section",scale:1.08}]},
    },{...DEFAULTS,width,height:width*9/16,scale:1});
    try{
      const positions=[];
      for(const at of [0,2,2.4,3,3,1,3]){
        await seekScenePage(page,at);
        if(at===3||at===2.4) positions.push(await page.evaluate(()=>{
          const line=document.querySelector("[data-sc-connector] div")!.getBoundingClientRect();
          const [a,b]=document.querySelectorAll("article");
          return [line.left-a!.getBoundingClientRect().right,line.right-b!.getBoundingClientRect().left];
        }));
      }
      const sizes=await page.locator("[data-sc-connector] span").evaluate(node=>{
        const style=getComputedStyle(node);
        return [style.paddingTop,style.paddingRight,style.borderRadius].map(v=>parseFloat(v));
      });
      assert.ok(sizes.every(size=>size>0),String(sizes));
      assert.equal(positions.length,4);
      assert.ok(positions.flat().every(d=>Math.abs(d)<.6));
      for(const [fault,reason] of [["hide",/missing transfer/],["shift",/detached transfer/],["focus",/wrong focus/],["owner",/wrong focus/]] as const) {
        await assert.rejects(page.evaluate(change=>{
          const link=document.querySelector<HTMLElement>("[data-sc-connector]")!;
          if (change==="hide") link.hidden=true;
          if (change==="shift") link.style.transform="translateX(5px)";
          if (change==="focus"||change==="owner")document.querySelector("[data-sc-primary]")!.removeAttribute("data-sc-primary");
          if (change==="owner")document.querySelector("article")!.setAttribute("data-sc-primary","");
          window.__scDirection!.observe(3);
        },fault),reason);
        await seekScenePage(page,1);
        await seekScenePage(page,3);
      }
      await page.evaluate(()=>{
        const cover=document.createElement("aside");
        const r=document.querySelector('[data-sc-object="router"]')!.getBoundingClientRect();
        Object.assign(cover.style,{position:"fixed",left:r.x+"px",top:r.y+"px",width:r.width+"px",
          height:r.height+"px",zIndex:"2147483647",background:"black",pointerEvents:"none"});
        document.documentElement.append(cover);
      });
      const cover=page.locator("aside");
      await assert.rejects(seekScenePage(page,3),/obscured router/);
      assert.equal(await cover.evaluate(n=>n.style.pointerEvents),"none");
      await cover.evaluate(n=>n.style.pointerEvents="auto");
      await assert.rejects(seekScenePage(page,3),/obscured router/);
      await cover.evaluate(n=>{n.style.pointerEvents="none";n.style.background="transparent";});
      await seekScenePage(page,3);
      await cover.evaluate(n=>n.remove());
      await seekScenePage(page,5.1);
      const drift=await page.locator("output").evaluate(n=>{
        const before=n.getBoundingClientRect().x;
        n.style.cssText="position:relative;left:1px";
        return n.getBoundingClientRect().x-before;
      });
      assert.ok(drift>.9);
      await assert.rejects(seekScenePage(page,5.8),/unexpected motion/);
      await page.locator("output").evaluate(n=>n.removeAttribute("style"));
      const rows=await sampleDirection(page,8,25);
      assert.deepEqual(rows.map(row=>row.id),["weigh","weigh","weigh","compare","compare","compare","return","return","return"]);
    }finally{await context.close();}
  }
});
