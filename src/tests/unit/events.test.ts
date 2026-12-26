import { test } from "node:test";
import assert from "node:assert/strict";
import { Ajv2020 } from "ajv/dist/2020.js";
import { eventSchema, parseEvents, resolveEvents, sfxTime } from "../../events.js";
import { cuesOf } from "../../film.js";

const timing = { starts:[0.5, 1.3], ends:[1.3, 3.2] };
const schedule = (items: unknown[]) => resolveEvents({
  beats:[{ moment:"first" }, {}], eventCues:parseEvents(JSON.stringify(items)),
}, timing, ".");

test("the event schema and parser distinguish recording edits from visual durations", () => {
  const valid = new Ajv2020().compile(eventSchema);
  const cue = { id:"slide-in", at:"@first.end+0.2", duration:0.8 };
  const take = { id:"reply", at:"b2-0.1", file:"takes/a.wav", from:0.2, length:0.8, gain:-3, fadeOut:0.04,
    caption:{ text:"Hi!", group:"together", start:"@slide-in", end:3 } };
  for (const item of [cue, take]) {
    assert.ok(valid(item), JSON.stringify(valid.errors));
    assert.doesNotThrow(() => parseEvents(JSON.stringify([item])));
  }
  for (const item of [{ ...cue, at:"b0" }, { ...cue, length:1 }, { ...cue, caption:true }, { ...cue, duration:0 },
    { ...cue, at:"@bad.end+x" }, { ...take, file:"https://example.invalid/take.wav" }, { ...take, speaker:" " },
    { ...take, caption:{ hide:true } }, { ...take, duration:2 }, { ...take, from:-1 }, { ...take, gain:30 }]) {
    assert.equal(valid(item), false, JSON.stringify(item));
    assert.throws(() => parseEvents(JSON.stringify([item])));
  }
});

test("forward references, beats and sound cues follow one clock while caption boundaries stay independent", () => {
  const events = schedule([
    { id:"reply", at:"@claim.end-0.15", duration:0.4, text:"B", caption:{ group:"both" } },
    { id:"claim", at:"@first.end+0.2", duration:0.5, text:"A",
      caption:{ group:"both", text:"Together", start:"b2", end:"b2.end" } },
    { id:"noise", at:"@claim", duration:0.4, text:"Hidden", caption:false },
  ]);
  assert.equal(events[0].start, 1.85);
  assert.equal(sfxTime("@reply.end+0.25", events, timing, 4), 2.5);
  const captions = events.flatMap(e => e.caption ?? []);
  assert.deepEqual(cuesOf([{ duration:4, beats:[], starts:[], at:2, captions }]),
    [{ start:3.3, end:5.2, text:"Together" }]);
});

test("missing, cyclic or conflicting anchors and empty captions fail before rendering", () => {
  const cue = { id:"item", at:1, duration:1 };
  for (const items of [[cue, cue], [{ ...cue, id:"first" }], [{ ...cue, at:"b3" }], [{ ...cue, at:"@missing" }],
    [{ ...cue, at:"@other" }, { ...cue, id:"other", at:"@item.end" }], [{ ...cue, at:"@first-1" }],
    [{ ...cue, caption:{ text:"Wrong order", start:3, end:2 } }], [{ ...cue, caption:{} }],
    [{ ...cue, caption:{ group:"same", text:"A" } }, { ...cue, id:"other", caption:{ group:"same", text:"B" } }]]) {
    assert.throws(() => schedule(items), JSON.stringify(items));
  }
});
