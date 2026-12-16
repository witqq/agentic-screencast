import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageTimeline, frameSubjects, projectRect } from "../../page.js";

test("timing follows named marks or seconds and rejects guesses", () => {
  const api = createPageTimeline(8, name => new Map([
    ["out", { start: 2, end: 3 }], ["in", { start: 6, end: 7 }],
  ]).get(name));
  assert.equal(api.progress(4, "out", "in"), .5);
  assert.equal(api.progress(5, 2), .5);
  assert.throws(() => api.progress(5, "in", "out"), /increasing/);
  assert.throws(() => api.progress(5, "missing"), /ambiguous/);
});
test("a stationary anchor keeps distant subjects in one crop, projection clips to destination", () => {
  const a = {x:10,y:30,width:20,height:20}, b = {...a, x:110};
  const crop = frameSubjects([a,b], {width:240,height:120}, 10, {x:20,y:40});
  assert.deepEqual(crop, {x:-100,y:-20,width:240,height:120});
  const out = {x:5,y:10,width:480,height:240};
  assert.deepEqual(projectRect({...b,x:130},crop,out), {x:465,y:110,width:20,height:40});
  assert.equal(projectRect({...b,x:140},crop,out), null);
  assert.throws(() => projectRect({...b,x:NaN},crop,out), RangeError);
  assert.throws(() => frameSubjects([],out), RangeError);
});
