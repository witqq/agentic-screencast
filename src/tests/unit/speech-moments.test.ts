import { test } from "node:test";
import assert from "node:assert/strict";
import { beatsOf } from "../../source.js";

test("two clauses in one paragraph keep their own speech and focus", () => {
  const beats = beatsOf(["@moment call", "@hold sender :: send(id)", "Send the ID,", "~ Send the eye dee,",
    "@moment receive", "@focus receiver :: take(id)", "then receive it.", "", "The handoff is complete."]);
  assert.deepEqual(beats, [
    {moment:"call", text:"Send the ID,", speech:"Send the eye dee,", focus:{hold:true,target:"sender",expression:"send(id)"}},
    {moment:"receive", text:"then receive it.", focus:{hold:false,target:"receiver",expression:"take(id)"}},
    {text:"The handoff is complete."}
  ]);
  assert.throws(() => beatsOf(["@moment call", "Hello", "@moment call", "Again"]), /unique/);
  assert.throws(() => beatsOf(["@moment call"]), /needs narration/);
});
