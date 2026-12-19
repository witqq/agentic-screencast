import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { mountScenePage, seekScenePage } from "../../scene-browser.js";
import { checkReading, editEdges, measuredDirection, preflightScenes } from "../../focus-check.js";
import { DEFAULTS } from "../../render.js";
import type { Transition } from "../../transition.js";
import type { StageFilm } from "../../scene-stage.js";

const whip={kind:"whip",duration:1} as Transition;
const leak={kind:"leak",duration:1} as Transition;
const fade={in:0,out:0};

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("phase and beat share a single focus and the same transition-adjusted preview",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"direction-beat-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const run=(cue:string,...args:string[])=>{
    writeFileSync(join(cwd,"story.md"),'# Show\nframe: {"width":640,"height":360,"fps":25}\nvoice: {"engine":"stub","cps":15}\n\n'+
      '## one · page\npage: focus.html\nzoom: 1\nspotFrom: none\nfade: none\n\n'+cue+"a".repeat(90)+
      '\n\n## two · slides.hero\ntitle: End\ntransition: whip 1\nduration: 3\n');
    return spawnSync(process.execPath,[cli,"build","story.md","--preflight",...args],{cwd,encoding:"utf8"});
  };
  writeFileSync(join(cwd,"focus.html"),'<html data-sc-page><p data-sc-object="origin" data-scene-target="origin">One</p>'+
    '<p data-scene-target="other">Two</p><script>window.renderAt=(t,clock)=>clock.direct(t,'+
    '[{at:0,id:"before",state:1,focus:"origin"},{at:6.5,id:"after",state:2}])</script></html>');
  for (const cue of ["","@focus origin\n"]) for (const args of [[],["--only","one"]]){
    const result=run(cue,...args);
    assert.equal(result.status,0,result.stdout+result.stderr);
    assert.equal(JSON.parse(result.stdout).directions.one.at(-1).id,"after");
  }
  assert.match(run("@focus other\n").stdout,/conflicting attention/);
});

test("the preview and build use the selected voice rate and prepared text",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"direction-pace-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  writeFileSync(join(cwd,"story.md"),'# Test\nvoice: {"engine":"stub","cps":30}\nframe: {"width":640,"height":360,"fps":10}\n\n'+
    '## one · page\npage: focus.html\nzoom: 1\nspotFrom: none\nfade: none\n\nX\n');
  for(const cps of [undefined,10]){
    writeFileSync(join(cwd,"focus.html"),'<html data-sc-page><p>One</p><script>window.renderAt=(t,clock)=>clock.direct(t,'+
      '[{at:0,id:"before",state:1},{at:'+(cps?7:5)+',id:"after",state:2}])</script></html>');
    const voice=JSON.stringify({engine:"stub",cps,rules:{say:{X:"a".repeat(90)}}});
    for(const mode of [["--preflight"],["--details"]]){
      const result=spawnSync(process.execPath,[cli,"build","story.md","--voice-json",voice,...mode],{cwd,encoding:"utf8"});
      assert.equal(result.status,0,result.stdout+result.stderr);
      const report=JSON.parse(result.stdout);
      assert.equal((report.directions??report.measuredDirections).one.at(-1).id,"after");
    }
  }
});

test("a one second transition consumes reading time even without beat focus",async()=>{
  const first={id:"first",provider:"page",kind:"page",beats:[],zoom:1,duration:6.2,
    effects:{fade},page:"example/pages/linked.html"};
  const second={...first,id:"second",transition:whip,duration:8};
  const frame={...DEFAULTS,width:1280,height:720,fps:25};
  const film={scenes:[first,second],frame} as unknown as StageFilm;
  const preview=await preflightScenes([first,second],film,process.cwd(),{codeStyle:false});
  assert.match(preview.failures.join(" "),/first.*return.*0.2s available/);
  const partial=await preflightScenes([first],{...film,scenes:[{chapter:"first"}],selection:{outgoing:whip}},process.cwd(),{codeStyle:false});
  assert.match(partial.failures.join(" "),/first.*return.*0.2s available/);
  const narrated={...first,duration:undefined,beats:[{text:"a".repeat(90)}]};
  const speech=await preflightScenes([narrated],{...film,scenes:[{chapter:"first"}],previewCps:15,
    selection:{outgoing:whip}},process.cwd(),{codeStyle:false});
  assert.deepEqual(speech.failures,[]);
  assert.equal(speech.directions.first?.at(-1)?.reading?.to,7.16);
  const scene={...first,__src:process.cwd(),starts:[],spoken:0};
  await assert.rejects(measuredDirection(scene,frame,editEdges([first,second],first)),/0.2s available/);
  await assert.rejects(measuredDirection(scene,frame,editEdges([first],first,{outgoing:whip})),/0.2s available/);
  assert.equal((await measuredDirection(scene,frame)).length,9);
  assert.equal((await measuredDirection({...scene,duration:7},frame,{outgoing:whip,fade})).length,9);
});

test("a joint takes 13 frames from the left and 12 from the right, a fade owns its own edge",()=>{
  const base={id:"read",time:0,source:0,visible:[]};
  const phase=(from:number,to:number)=>({...base,reading:{from,to,seconds:1}});
  assert.doesNotThrow(()=>checkReading(phase(0,1.48),4,25,{incoming:leak,fade}));
  assert.throws(()=>checkReading(phase(0,1.44),4,25,{incoming:leak,fade}),/available/);
  assert.doesNotThrow(()=>checkReading(phase(2.48,4),4,25,{outgoing:leak,fade}));
  assert.throws(()=>checkReading(phase(2.52,4),4,25,{outgoing:leak,fade}),/available/);
  assert.throws(()=>checkReading(phase(0,1.1),4,25,{fade:{in:.5}}),/available/);
  assert.throws(()=>checkReading(phase(2.92,4),4,25,{fade:{out:.4}}),/available/);
});

test("the built-in fade reserves time and does not mask an unrelated obstruction",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  for(const width of [1280,1920]){
    const frame={...DEFAULTS,width,height:width*9/16,fps:25};
    const scenes=["linked","call","replay"].map(id=>({
      id,provider:"page",kind:"page",beats:[],zoom:1,duration:8,page:"example/pages/"+id+".html",
      ...(width===1280?{effects:{fade:{in:.35,out:.35}}}:{})
    }));
    const film={scenes,frame} as unknown as StageFilm;
    assert.deepEqual((await preflightScenes(scenes,film,process.cwd(),{codeStyle:false})).failures,[]);
    const first={...scenes[0]!,__src:process.cwd(),starts:[],spoken:0};
    assert.equal((await measuredDirection(first,frame)).length,9);
    await assert.rejects(measuredDirection({...first,duration:6.1},frame),/reading needs/);
    const {page,context}=await mountScenePage(browser,first,frame);
    try{
      await page.evaluate('phases[0].link={from:"order",to:"router",value:"10",duration:1}');
      for(const at of [.12,7.88,2.4,.12,7.88]){
        await seekScenePage(page,at);
        const order=await page.evaluate(()=>{
          const fade=document.querySelector<HTMLElement>("#__st #__fade")!;
          const parts=document.querySelectorAll<HTMLElement>("[data-sc-connector] > div,[data-sc-connector] > span");
          const before=(part:HTMLElement)=>{
            const b=part.getBoundingClientRect();
            const top=document.elementsFromPoint(b.left+b.width/2,b.top+b.height/2);
            return top.indexOf(fade)>=0&&top.indexOf(part)>top.indexOf(fade);
          };
          try{
            for(const node of [fade,...parts])node.style.pointerEvents="auto";
            return [...parts].map(before);
          }finally{for(const node of [fade,...parts])node.style.removeProperty("pointer-events");}
        });
        assert.deepEqual(order,[true,true]);
      }
      await seekScenePage(page,.12);
      assert.ok(await page.evaluate(()=>Number(getComputedStyle(document.querySelector<HTMLElement>("#__st #__fade")!).opacity)>0));
      await page.evaluate(()=>{
        const cover=document.createElement("aside");
        Object.assign(cover.style,{position:"fixed",inset:"0",pointerEvents:"none",zIndex:"2147483647"});
        document.documentElement.append(cover);
      });
      await seekScenePage(page,.12);
      await page.locator("aside").evaluate(n=>n.style.background="black");
      await assert.rejects(seekScenePage(page,.12),/obscured order/);
    }finally{await context.close();}
  }
});
