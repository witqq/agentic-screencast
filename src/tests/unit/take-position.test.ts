import assert from "node:assert/strict";
import { test } from "node:test";
import { takePosition } from "../../page.js";
import { importEvents } from "../../capture-events.js";
import type { TakeRect } from "../../capture.js";

test("reject a bad clock or box atomically, align on an event rather than recording start",()=>{
  const marks:Record<string,number>={},rects:Record<string,TakeRect>={};
  const click={name:"click",at:12000,rect:[.25,.25,.5,.5] as TakeRect};
  for(const other of [{name:"click",at:11000},{name:"b",at:9},{name:"b",at:15001},
    {name:"b",at:11000,rect:[.8,0,.5,.5] as TakeRect}]){
    assert.throws(()=>importEvents([click,other],10000,15000,marks,rects));
    assert.deepEqual(marks,{});
    assert.deepEqual(rects,{});
  }
  importEvents([click,{name:"done",at:12500}],10000,15000,marks,rects);
  assert.deepEqual(marks,{click:2,done:2.5});
  const track={log:{marks,rects,size:{width:200,height:200},recordedSize:{width:1600,height:800}},anchor:"click",at:1,duration:6};
  const output={x:1.25,y:2.75,width:301,height:301};
  const first=takePosition(1,track,output);
  assert.deepEqual(first.box,{x:10.65625,y:87.40625,width:18.8125,height:18.8125});
  assert.equal(first.time,2);
  const target={x:0,y:0,width:400,height:200};
  assert.deepEqual(takePosition(1,track,target).box,{x:12.5,y:12.5,width:25,height:25});
  assert.deepEqual(takePosition(1,{...track,log:{...track.log,nativeScale:4}},target).box,
    {x:50,y:50,width:100,height:100});
  assert.deepEqual(takePosition(1,{...track,log:{...track.log,recordedSize:target}},target).box,
    {x:50,y:50,width:100,height:100});
  assert.deepEqual(takePosition(1,{...track,log:{marks,rects,size:track.log.size}},
    {x:0,y:0,width:400,height:200}).box,{x:150,y:50,width:100,height:100});
  assert.equal(takePosition(1,{...track,mark:"done"},output).age,-.5);
  assert.throws(()=>takePosition(5,track,output),/outside/);
  assert.throws(()=>takePosition(1,{...track,anchor:"unknown"},output),/missing/);
  assert.deepEqual(takePosition(1,track,output),first);
});

import { liveCamera } from "../../live-camera.js";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { acceptTake } from "../../take-files.js";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("historical anchors never repeat input and a failing camera cannot populate the next attempt",t=>{
  const dir=mkdtempSync(join(tmpdir(),"event-camera-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,"source.webm"),"fixture");
  const script=join(dir,"capture.cjs");
  const run=`const fs=require("node:fs");
    const plan=JSON.parse(process.env.AGENTIC_SCREENCAST_TAKE_CAMERA);
    fs.writeFileSync("started","yes");
    fs.writeFileSync(plan.output,"fixture");
    fs.writeFileSync(plan.output+".marks.json",JSON.stringify({cameraPlan:plan.hash,marks:{begin:1}}));`;
  writeFileSync(script,run+"process.exit(1);");
  const scene={id:"test",page:"source.webm",overlay:{camera:[{at:1.2,hold:1,area:[0,0,.4,.4] as TakeRect}]}};
  const save=(events:string[])=>writeFileSync(join(dir,"source.webm.marks.json"),JSON.stringify({
    marks:{begin:.1,apply:1},events,script:{path:script,args:[],cwd:dir},trimmed:0}));
  save(["apply"]);
  assert.deepEqual(liveCamera(scene,dir,false),{baked:false});
  scene.overlay.camera[0]!.at=.5; // ordinary mark, same historical recording
  assert.deepEqual(liveCamera(scene,dir,false),{baked:false});
  assert.equal(existsSync(join(dir,"started")),false);
  save([]);
  assert.ok("failed" in liveCamera(scene,dir,false));
  assert.deepEqual(liveCamera(scene,dir,false,undefined,false),{baked:false,pending:true});
  writeFileSync(script,run);
  mkdirSync(join(dir,"source.webm.blocked.cam.webm"));
  assert.ok("failed" in liveCamera({...scene,id:"blocked"},dir,false));
  assert.deepEqual(liveCamera({...scene,id:"blocked"},dir,false,undefined,false),{baked:false,pending:true});
  const ok=liveCamera(scene,dir,false);
  assert.ok(ok.baked&&ok.recorded);
  const next=liveCamera(scene,dir,false,undefined,false);
  assert.ok(next.baked&&!next.recorded);
});

test("a failed journal rename restores the previous recording and metadata",t=>{
  const dir=mkdtempSync(join(tmpdir(),"previous-take-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const take=join(dir,"source.webm"), next=join(dir,"attempt.webm");
  writeFileSync(take,"previous");
  writeFileSync(take+".marks.json","previous marks");
  writeFileSync(next,"new"); // second rename cannot find the staged journal
  assert.throws(()=>acceptTake(next,take));
  assert.equal(readFileSync(take,"utf8"),"previous");
  assert.equal(readFileSync(take+".marks.json","utf8"),"previous marks");
});
