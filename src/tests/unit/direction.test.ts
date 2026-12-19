import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageTimeline } from "../../page.js";
import { directionFailures } from "../../direction-check.js";

test("the source pauses and replays while the presentation continues",()=>{
  const clock=createPageTimeline(10,name=>name==="stop"?{start:2,end:4}:undefined);
  const phases=[{id:"enter",at:0,state:[0,1]},{id:"pause",at:"stop",state:[1,2],rate:0},
    {id:"resume",at:5,state:[1,3],rate:.5},{id:"repeat",at:8,source:0,state:[0,1]}];
  const at=(t:number)=>clock.direct(t,phases);
  const paused=at(3);
  assert.equal(paused.source,2);
  assert.equal(at(4).source,2);
  assert.equal(at(7).source,3);
  assert.equal(at(9).source,1);
  assert.deepEqual(at(3),paused);
  assert.throws(()=>clock.direct(0,[phases[0]!,phases[0]!]),/order/);
  assert.throws(()=>clock.direct(0,[{...phases[0]!,link:{from:"a",to:"b",duration:1,value:" "}}]),/transfer/);
  assert.throws(()=>clock.direct(0,[{...phases[0]!,read:9,views:{plane:{scale:2,x:0,y:0,move:2}}}]),/reading/);
});

test("geometry alone cannot confirm the rendered phase or its endpoints",()=>{
  const plan={id:"middle",time:1,source:2,focus:"box",link:["box","rule"],visible:["box","rule"]};
  const check=(direction:typeof plan)=>directionFailures([plan],[{frame:25,direction}],25);
  assert.deepEqual(check(plan),[]);
  assert.equal(check({...plan,id:"last"}).length,1);
  assert.equal(check({...plan,link:["rule","box"]}).length,1);
  assert.equal(check({...plan,visible:["box"]}).length,1);
  assert.equal(directionFailures([plan],[],25).length,1);
});

import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sceneForSegmentKey } from "../../segment-key.js";
import { reusableSegment, saveSegmentReceipt } from "../../render-inputs.js";

test("the directed page receipt follows source identity, not live render state", t=>{
  const root=mkdtempSync(join(tmpdir(),"direction-cache-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const scene={page:"linked.html",duration:8};
  const source=readFileSync("example/pages/linked.html");
  writeFileSync(join(root,scene.page),source);
  const receipt=(input:Record<string,unknown>)=>join(root,createHash("md5").update(JSON.stringify(sceneForSegmentKey(input))).digest("hex")+".render-inputs.json");
  const key="d".repeat(32);
  saveSegmentReceipt(receipt({...scene,__render:{starts:[0,2,5]},__at:18}),key,[
    {path:scene.page,digest:createHash("sha256").update(source).digest("hex")}
  ]);
  assert.equal(reusableSegment(receipt(scene),root),key);
  writeFileSync(join(root,scene.page),"changed");
  assert.equal(reusableSegment(receipt(scene),root),undefined);
});
