import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectTrack, type TrackExpectation } from "../../diagnostics.js";
import type { FrameStrip } from "../../compiler.js";

test("marked boxes expose contact, clipping, absence, duplication and jumps only where observable",()=>{
  const scene="station", object="shipment";
  const box=(x:number,id=object)=>({kind:"dom" as const,id,x,y:20,width:10,height:10});
  const cue={scene,kind:"event" as const,id:"docked",start:4.1,end:4.3,timing:"scheduled" as const};
  const samples=[[box(5)],[box(25),box(35,"pier")],[box(26),box(42,"pier")],[],[box(60),box(70)],[box(95)],[box(101)]];
  const strip:FrameStrip & {width:number;height:number}={contract:"frame-strip/1",width:100,height:100,fps:10,cues:[cue],
    frames:samples.map((objects,frame)=>({scene,frame,objects,time:4+frame/10,at:frame/10,
      file:"",cached:false,digest:"",active:frame===1||frame===2?[cue]:[]}))};
  const rule:TrackExpectation={scene,object,during:cue,contact:{with:"pier",here:[1,.5],there:[0,.5],tolerance:1}};
  const result=inspectTrack(strip,rule);
  assert.equal(result.contacts,2);
  assert.deepEqual(result.findings.map(f=>[f.code,f.time,f.observed]),[["contact",4.2,6]]);
  assert.deepEqual(inspectTrack(strip,{scene,object,maxSpeed:100}).findings.map(f=>[f.frame,f.code]),
    [[1,"jump"],[3,"missing"],[4,"duplicate"],[5,"crop"],[6,"outside"]]);
  assert.equal(inspectTrack({...strip,frames:[]},rule).findings[0].code,"insufficient");
  assert.throws(()=>inspectTrack(strip,{scene,object,during:{kind:"mark",id:"lost"}}),/missing or ambiguous/);
});
