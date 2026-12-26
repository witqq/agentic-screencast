import { test } from "node:test";
import assert from "node:assert/strict";
import { locateFrame, type FrameStrip } from "../../compiler.js";

function interval(offset:number, start:number, duration:number, times:number[]):FrameStrip {
  const cue = {scene:"bus", id:"write",kind:"event" as const,start:offset+start,end:offset+start+duration,timing:"scheduled" as const};
  return {contract:"frame-strip/1",fps:10,cues:[cue],frames:times.map(at=>({
    scene:"bus",time:offset+at,at,frame:Math.round(10*at),objects:[],active:[cue],digest:"",file:"",cached:false,
  }))};
}

test("a comment refers to progress on the named interval, with explicit uncertainty between samples",()=>{
  const origin = interval(2,1,2,[1.5]);
  const current = interval(4,2,4,[2,2.9,3.5]);
  const address = {scene:"bus",kind:"event",id:"write",time:3.5,at:1.5,frame:15};
  const result = locateFrame(origin,current,address);
  assert.equal(result.status,"matched");
  if (result.status !== "matched") return;
  assert.equal(result.frame.frame,29);
  assert.equal(result.time,7);
  assert.ok(Math.abs(result.error+.1)<1e-7);
  assert.equal(locateFrame(origin,interval(4,2,4,[2.9,3.1]),address).status,"ambiguous");
  assert.equal(locateFrame(origin,current,{...address,time:2.5}).status,"missing");
  assert.equal(locateFrame(origin,origin,{...address,id:"gone"}).status,"missing");
  assert.equal(locateFrame(origin,current,{scene:"bus",frame:15}).status,"missing");
  assert.equal(locateFrame(origin,interval(7,1,2,[1.5]),{scene:"bus",frame:15}).status,"matched");
  origin.cues[0].kind="beat";
  assert.equal(locateFrame(origin,origin,{...address,kind:"beat"}).status,"unstable");
  origin.cues[0].id="b1";
  assert.equal(locateFrame(origin,origin,{...address,kind:"beat",id:"b1"}).status,"unstable");
});
