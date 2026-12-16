import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { parseSource, speechPlan, audienceParagraphs, visualScript } from "../../compiler.js";
import { PRODUCT_ROOT } from "../../self-hash.js";
import { readingTime } from "../../reading-time.js";

const overlap = {kind:"whip",duration:0.4};
const joint = {kind:"leak",duration:0.2};

test("a measured beat under the outgoing transition leaves no reading gap",()=>{
  // At 25 fps the joint transition uses 3 of 5 frames here. Both clips share all 10 overlap frames.
  const result = readingTime(3,[{start:0.18,end:1.75},{start:2,end:2.94}],25,overlap,joint);
  assert.deepEqual(result,{status:"known",start:0.4,end:2.88,gaps:[{start:1.75,end:2}],clipped:["b1","b2"]});
  assert.deepEqual(readingTime(3,[],25,joint,overlap),{
    status:"known",start:0.08,end:2.6,gaps:[{start:0.08,end:2.6}],clipped:[]
  });
});
test("a missing duration differs from a filled scene or two touching edges",()=>{
  assert.deepEqual(readingTime(undefined,[],25),{status:"unknown-duration"});
  assert.deepEqual(readingTime(2,[{start:0,end:2}],25),{status:"known",start:0,end:2,gaps:[],clipped:[]});
  assert.deepEqual(readingTime(0.8,[],25,overlap,overlap),{status:"known",start:0.4,end:0.4,gaps:[],clipped:[]});
});
test("a reveal survives visual review without leaking into the first spoken reading",async ()=>{
  const path = join(PRODUCT_ROOT,"example/storytelling/reading-time.md");
  const source = parseSource(path);
  const script = (options:Parameters<typeof visualScript>[2]) => visualScript(path,source,options);
  assert.deepEqual(audienceParagraphs(speechPlan(source)),[
    "The gate closes in twelve minutes. Eight minutes on the bus and three on foot leave one minute to spare.",
    "But the footbridge adds a minute. We have to arrive before the gate closes. Reaching it exactly at closing time means we miss the train."
  ]);
  const plan=await script({});
  assert.equal(plan.timing,"estimated");
  assert.deepEqual(plan.scenes[1].reading,{status:"known",start:0.4,end:2.88,gaps:[{start:0.4,end:2.88}],clipped:[]});
  const incoming = plan.scenes[2].reading;
  assert.ok(incoming?.status === "known");
  assert.equal(incoming.start,0.08);
  assert.deepEqual((await script({around:"map"})).scenes[1].reading,plan.scenes[1].reading);
  assert.deepEqual((await script({scene:"crossing"})).scenes[0].reading,{status:"isolated"});
  assert.equal("reading" in (await script({audience:true})).scenes[1],false);
});

test("rounded receipt endpoints do not invent a clipped beat or a spare tail",()=>{
  const take={frames:31,start:0,end:1.033};
  const spans=[{start:0,end:31/30}];
  assert.deepEqual(readingTime(take,spans,30),{status:"known",start:0,end:1.033333,gaps:[],clipped:[]});
  const shifted={frames:31,start:1.033,end:2.067};
  assert.deepEqual(readingTime(shifted,spans,30).gaps,[]);
});
