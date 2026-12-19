import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { mountScenePage, seekScenePage } from "../../scene-browser.js";
import { DEFAULTS } from "../../render.js";
import { resolveTheme } from "../../theme.js";
import { capturePage, recordTake, type TakeMarks } from "../../capture.js";
import { marksOf } from "../../marks.js";
import { cameraTake } from "../../video-material.js";
import { takePosition } from "../../page.js";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { liveCamera } from "../../live-camera.js";

test("recording another camera does not repeat sibling browser events",t=>{
  const root=mkdtempSync(join(tmpdir(),"mixed-event-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const script=join(root,"mixed.mjs");
  writeFileSync(script,`import {recordTake} from "${new URL("../../capture.js",import.meta.url).href}";
    import {appendFileSync} from "node:fs";
    await recordTake({output:"a.webm",trimStart:false,prepare:async()=>{appendFileSync("calls","P")}},async take=>{
      appendFileSync("calls","A");
      const at=await take.page.evaluate(()=>performance.timeOrigin+performance.now());
      await take.events([{name:"apply",at}]);
    });
    await recordTake({output:"b.webm",trimStart:false}, async take=>{
      appendFileSync("calls","B");
      await take.mark("btn");
    });`);
  const {NODE_TEST_CONTEXT:_test,...env}=process.env;
  execFileSync(process.execPath,[script],{cwd:root,env:{...env,TMPDIR:root}});
  const alias=join(root,"alias");
  symlinkSync(root,alias,"junction");
  const live=liveCamera({id:"second",page:"b.webm",overlay:{camera:[{at:.1,hold:1,area:[0,0,.4,.4]}]}},alias,false);
  assert.ok(live.baked,JSON.stringify(live));
  assert.equal(readFileSync(join(root,"calls"),"utf8"),"PABB");
});

test("native window size is distinct from requested WebM dimensions",async t=>{
  const root=mkdtempSync(join(tmpdir(),"window-event-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:null});
  await page.setContent('<button style="position:absolute;inset:25%;background:red">Apply</button>');
  const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
  const size={width:viewport.width*2,height:viewport.height*2},output=join(root,"take.webm");
  const take=await capturePage(page,{output,size,trimStart:false});
  await take.mark("apply",page.locator("button"));
  await page.mouse.click(viewport.width/2,viewport.height/2);
  await take.finish();
  const log:TakeMarks=JSON.parse(readFileSync(output+".marks.json","utf8"));
  assert.deepEqual(log.size,viewport);
  const box=takePosition(1,{log,anchor:"apply",at:1,duration:10},{x:0,y:0,...size}).box!;
  const click=cameraTake(output,marksOf(output),{},size)!.clicks[0]!;
  assert.deepEqual([click.x,click.y],[.25,.25]);
  const ffmpeg=createRequire(import.meta.url)("ffmpeg-static") as string;
  const pixel=execFileSync(ffmpeg,["-nostdin","-loglevel","error","-ss","0.1","-i",output,"-frames:v","1",
    "-vf","crop=8:8:"+(box.x+30)+":"+(box.y+30),"-pix_fmt","rgb24","-f","rawvideo","-"]);
  assert.ok(pixel[0]!>200&&pixel[1]!<50&&pixel[2]!<50);
});

test("a shared click keeps the second result late across pause, slowdown and reverse seek",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const {page,context}=await mountScenePage(browser,{
    __src:process.cwd(),page:"example/pages/replay.html",duration:8,theme:resolveTheme(undefined),
    starts:[],spoken:0,effects:{fade:{in:0,out:0}},
  },{...DEFAULTS,width:1280,height:720,scale:1});
  t.after(()=>context.close());
  const seek=async(time:number)=>{
    await seekScenePage(page,time);
    return page.locator("section span").allTextContents();
  };
  assert.deepEqual(await seek(0),["Start","Start"]);
  assert.deepEqual(await seek(2),["Ready","Working"]);
  assert.deepEqual(await seek(3),["Working","Working"]);
  const ring=page.locator("article i").first();
  const box=await ring.boundingBox();
  assert.ok(box);
  assert.equal(await ring.evaluate(n=>getComputedStyle(n).pointerEvents),"none");
  await seek(3.9);
  assert.deepEqual(await ring.boundingBox(),box);
  assert.deepEqual(await seek(6),["Ready","Working"]);
  assert.deepEqual(await seek(7.5),["Ready","Ready"]);
  assert.deepEqual(await seek(2),["Ready","Working"]);
  await page.evaluate("tracks[0].duration=1.5");
  await assert.rejects(seek(6),/outside/);
});

test("a seek decodes both delayed responses before sampling a real frame",async t=>{
  const root=mkdtempSync(join(tmpdir(),"event-replay-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const ffmpeg=createRequire(import.meta.url)("ffmpeg-static") as string;
  for(const [id,after] of [["one",1.5],["two",4.5]] as const) {
    execFileSync(ffmpeg,["-nostdin","-loglevel","error","-f","lavfi","-i","color=c=red:s=96x54:d=6:r=10",
      "-vf","drawbox=color=lime:t=fill:enable='gte(t,"+after+")'","-c:v","libvpx-vp9",join(root,id+".webm")]);
  }
  const html=readFileSync("example/pages/replay.html","utf8")
    .replace(/<section data-sc-object="(\w+)"><span><\/span><\/section>/g,
      '<video muted preload="auto" data-sc-object="$1" src="$1.webm"></video>');
  writeFileSync(join(root,"replay.html"),html);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const {page,context}=await mountScenePage(browser,{
    __src:root,page:"replay.html",duration:8,theme:resolveTheme(undefined),
    starts:[],spoken:0,effects:{fade:{in:0,out:0}},
  },{...DEFAULTS,width:1280,height:720,scale:1});
  t.after(()=>context.close());
  for(const [time,expected,ready] of [[3,["one@1.0000","two@3.0000"],[false,false]],
    [6,["one@2.0000","two@4.0000"],[true,false]],[7.5,["one@2.7500","two@4.7500"],[true,true]],
    [3,["one@1.0000","two@3.0000"],[false,false]]] as const){
    await seekScenePage(page,time);
    assert.deepEqual(await page.evaluate(()=>window.__scDirection!.last!.takes),expected);
    // Read the two painted surfaces in one screenshot. Browser security
    // prevents canvas reads of a file: video even beside the local page.
    const input=await page.screenshot({clip:{x:0,y:250,width:1280,height:8}});
    const rgb=execFileSync(ffmpeg,["-nostdin","-loglevel","error","-i","pipe:0",
      "-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"],{input});
    assert.deepEqual([300,970].map(x=>rgb[x*3+1]!>200?true:rgb[x*3]!>200?false:null),ready);
  }
  await page.evaluate("tracks[1].log.marks.click=5");
  await assert.rejects(seekScenePage(page,7.5),/outside recorded/);
});

test("browser input joins existing marks and trimming cannot erase a prior recording",async t=>{
  const root=mkdtempSync(join(tmpdir(),"event-log-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const output=join(root,"example.webm");
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:800,height:450},deviceScaleFactor:2});
  await page.setContent('<button style="position:absolute;inset:25%;background:red" onpointerdown="window.press=performance.timeOrigin+performance.now()">Apply</button>');
  const take=await capturePage(page,{output,trimStart:false,size:{width:1600,height:900}});
  await take.mark("begin");
  await page.mouse.click(400,225);
  const at=await page.evaluate<number>("window.press");
  await take.events([{name:"apply",at,rect:[.25,.25,.5,.5]}]);
  await assert.rejects(take.events([{name:"begin",at}]),/duplicate/);
  assert.throws(()=>take.mark("apply"),/Duplicate/);
  await take.finish();
  const log:TakeMarks=JSON.parse(readFileSync(output+".marks.json","utf8"));
  assert.equal(log.version,1);
  assert.deepEqual(log.events,["apply"]);
  assert.deepEqual(log.rects?.apply,[.25,.25,.5,.5]);
  assert.ok(Math.abs(log.marks.apply!-log.clicks[0]!.t)<.02);
  assert.equal(log.recordedSize?.width,1600);
  assert.equal(log.size.width,800);
  assert.equal(log.nativeScale,1);
  const prior=readFileSync(output);
  await page.setContent("<body></body>");
  const blank=await capturePage(page,{output});
  await blank.events([{name:"before",at:await page.evaluate(()=>performance.timeOrigin+performance.now())}]);
  await page.waitForTimeout(550);
  await page.evaluate(()=>document.body.style.background="linear-gradient(red,blue)");
  await assert.rejects(blank.finish(),/Trim removes event/);
  assert.deepEqual(readFileSync(output),prior);
  assert.deepEqual(JSON.parse(readFileSync(output+".marks.json","utf8")),log);
  const size=log.recordedSize!;
  const box=takePosition(1,{log,anchor:"apply",at:1,duration:10},{x:0,y:0,...size}).box!;
  const regular=marksOf(output)!;
  assert.deepEqual(regular.rects!.apply,[box.x/size.width,box.y/size.height,box.width/size.width,box.height/size.height]);
  const click=cameraTake(output,regular,{},size)!.clicks[0]!;
  assert.deepEqual([click.x*size.width,click.y*size.height],[box.x+box.width/2,box.y+box.height/2]);
  const ffmpeg=createRequire(import.meta.url)("ffmpeg-static") as string;
  const pixel=execFileSync(ffmpeg,["-nostdin","-loglevel","error","-ss","0.1","-i",output,"-frames:v","1",
    "-vf","crop=8:8:"+(box.x+30)+":"+(box.y+30),"-pix_fmt","rgb24","-f","rawvideo","-"]);
  assert.ok(pixel[0]!>200&&pixel[1]!<50&&pixel[2]!<50,"the recorded button occupies the projected box");
});

test("a failed recording callback never publishes its partial take",async t=>{
  const root=mkdtempSync(join(tmpdir(),"previous-event-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const output=join(root,"example.webm");
  writeFileSync(output,"before");
  writeFileSync(output+".marks.json","{}");
  for(const invalid of [true,false]) {
    await assert.rejects(recordTake({output,trimStart:false},async take=>{
      const at=await take.page.evaluate(()=>performance.timeOrigin+performance.now());
      await take.events([{name:"start",at:invalid?0:at}]);
      throw new Error("interrupted");
    }),invalid?/outside recording/:/interrupted/);
    assert.equal(readFileSync(output,"utf8")==="before",true);
    assert.equal(readFileSync(output+".marks.json","utf8"),"{}");
  }
});

test("a caller's Chromium launch scale fills the WebM without a new capture option", async t=>{
  const root=mkdtempSync(join(tmpdir(),"native-event-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const browser=await chromium.launch({args:["--force-device-scale-factor=2"]});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:800,height:450},deviceScaleFactor:2});
  await page.setContent('<button style="position:absolute;inset:25%;background:red">Apply</button>');
  const output=join(root,"scale.webm");
  const size={width:1600,height:900};
  const take=await capturePage(page,{output,trimStart:false,size});
  await take.mark("apply",page.locator("button"));
  await page.mouse.click(400,225);
  await take.finish();
  const regular=marksOf(output)!;
  assert.deepEqual(regular.rects!.apply,[.25,.25,.5,.5]);
  const click=cameraTake(output,regular,{},size)!.clicks[0]!;
  assert.deepEqual([click.x,click.y],[.5,.5]);
  assert.ok(!regular.padded);
  const ffmpeg=createRequire(import.meta.url)("ffmpeg-static") as string;
  const pixel=execFileSync(ffmpeg,["-nostdin","-loglevel","error","-ss","0.1","-i",output,"-frames:v","1",
    "-vf","crop=8:8:1100:600","-pix_fmt","rgb24","-f","rawvideo","-"]);
  assert.ok(pixel[0]!>200&&pixel[1]!<50&&pixel[2]!<50,"the button fills the expected area of the recording");
});
