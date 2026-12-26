import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageTimeline, type MouthCorrection, type PageEvent } from "../../page.js";

const events: PageEvent[] = [
  { id: "pass", start: 1, end: 3 },
  { id: "a", start: 2, end: 2.06, speaker: "A", text: "Yes", levels: [0, 1, 0] },
  { id: "b", start: 2, end: 2.06, speaker: "B", text: "Yes", levels: [1, 0, .2] },
];
const timeline = createPageTimeline(5, undefined, events);

test("an image sequence follows its edited interval, holding the end frames without copying artwork", () => {
  const frames = [{ name: "first" }, { name: "middle" }, { name: "last" }];
  const span = { start: .2, end: .5 };
  assert.equal(timeline.sequence(0, span, frames), frames[0]);
  assert.equal(timeline.sequence(.3, span, frames), frames[1]);
  assert.equal(timeline.sequence(.5, span, frames), frames[2]);
  assert.equal(timeline.sequence(4, span, frames), frames[2]);
  assert.equal(timeline.sequence(.3, { ...span, end: .8 }, frames), frames[0]);
  assert.throws(() => timeline.sequence(1, "pass", []), /frame/);
});

test("corrections move with the voice and stale or overlapping intervals identify the event", () => {
  const edits: MouthCorrection[] = [{ start: .01, end: .02, open: .8 }, { start: .02, end: .04, open: 0 }];
  for (const start of [1, 2]) {
    const page = createPageTimeline(3, undefined, [{ ...events[1], start, end: start + .06 }]);
    assert.equal(page.mouth(start + .01, "a", edits), .8);
    assert.equal(page.mouth(start + .02, "a", edits), 0);
    assert.ok(page.mouth(start + .02, "a") > .99);
    for (const edit of [{ start: .03, end: .05, open: 1 }, { start: .05, end: .07, open: 1 },
      { start: .04, end: .06, open: 2 }]) {
      assert.throws(() => page.mouth(start + .01, "a", [...edits, edit]), /correction 2 for a/);
    }
  }
});

test("parallel voices and motion use presentation time while the recorded source holds", () => {
  const phases = [{ at: 0, id: "start", state: 1 }, { at: "pass", id: "pause", state: 2, rate: 0 }];
  assert.equal(timeline.phase(2.02, phases).source, 1);
  assert.equal(timeline.phase(3, phases).source, 1);
  assert.equal(timeline.progress(2, "pass"), .5);
  assert.deepEqual(timeline.active(2).map(e => e.id), ["pass", "a", "b"]);
  assert.deepEqual(timeline.active(2.06).map(e => e.id), ["pass"]);
  assert.ok(timeline.mouth(2.02, "a") > .99);
  assert.ok(timeline.mouth(2.02, "b") < .01);
  assert.equal(timeline.mouth(2.02, "a", 0), 0);
  assert.equal(timeline.mouth(2.06, "b"), 0);
  assert.equal(timeline.mouth(2, "pass"), 0);
  assert.throws(() => timeline.mouth(2, "missed"), /missed/);
  assert.throws(() => createPageTimeline(5, () => ({ start: 1, end: 2 }), events), /ambiguous/);
});

test("a pass samples moving grips at release and catch, then follows the new grip", () => {
  const left = (t: number) => timeline.anchor({ x: 10 * t, y: 50, scale: 2, anchors: { hand: { x: 10, y: 0 } } }, "hand");
  const right = (t: number) => timeline.anchor({ x: 100 + t * 20, y: 50, mirror: true }, { x: 10, y: 0 });
  const at = (t: number) => timeline.transfer(t, "pass", left, right, { arc: 25 });
  assert.deepEqual(at(.5), { x: 25, y: 50, owner: "from", progress: 0 });
  assert.deepEqual(at(1), { x: 30, y: 50, owner: "flight", progress: 0 });
  const middle = at(2);
  assert.deepEqual(middle, { x: 90, y: 25, owner: "flight", progress: .5 });
  assert.deepEqual(at(3), { x: 150, y: 50, owner: "to", progress: 1 });
  assert.equal(at(4).x, 170);
  assert.deepEqual(at(2), middle);
  assert.throws(() => timeline.anchor({ x: 1, y: 2, anchors: {} }, "hand"), /hand/);
});

test("a secondary part follows through a stop and settles without prior frames", () => {
  const at = (t: number) => timeline.path(t, [
    { at: "pass", x: 0, y: 0 }, { at: "a", x: 100, y: 0, arc: 20 }, { at: 3, x: 100, y: 0 },
  ]);
  assert.deepEqual(at(0), { x: 0, y: 0 });
  assert.deepEqual(at(1.5), { x: 50, y: -20 });
  assert.ok(timeline.inertia(1.5, at).x < 50);
  assert.ok(timeline.inertia(2.12, at).x > 100);
  assert.deepEqual(timeline.inertia(2.3, at), at(2));
  assert.deepEqual(timeline.inertia(1.5, at, 0), at(1.5));
  assert.throws(() => timeline.path(0, [{ at: 2, x: 0, y: 0 }, { at: "pass", x: 1, y: 1 }]), /increasing/);
});

test("a swinging panel holds its hinge while the handle and bounding box follow the same shear", () => {
  const panel = { x: 300, y: 50, pivot: { x: 10, y: 10 }, scaleX: 1.25, shearY: -.125,
    anchors: { handle: { x: 90, y: 50 } } };
  assert.deepEqual(timeline.anchor(panel, panel.pivot), { x: 300, y: 50 });
  assert.deepEqual(timeline.anchor(panel, "handle"), { x: 400, y: 80 });
  assert.deepEqual(timeline.bounds(panel, { x: 10, y: 10, width: 80, height: 40 }),
    { x: 300, y: 40, width: 100, height: 50 });
});

test("reactions can anticipate a jump, settle, breathe or hold, and a hand-set lid wins during a blink", () => {
  const still = { x: 0, y: 50 };
  const act = (t: number) => timeline.act(t, still, {
    energy: 2, reactions: [{ kind: "jump", during: "pass", amount: 10, lead: .4, settle: .5 }],
  });
  assert.ok(act(.8).y > still.y);
  assert.equal(act(2).y, 30);
  assert.ok(act(3.1).y > still.y);
  assert.equal(act(3.5).y, still.y);
  assert.equal(timeline.act(.25, still, { breath: 2, pace: 2 }).y, 48);
  assert.equal(timeline.act(.5, still, { breath: 2, energy: 0 }).y, 50);
  assert.deepEqual(timeline.act(2, still, false), still);
  const gaze = { look: { x: 4, y: 6 }, during: "pass", blinks: ["a"], duration: .2 };
  assert.deepEqual(timeline.eyes(2, gaze), { x: 2, y: 3, closed: 0 });
  assert.ok(timeline.eyes(2.1, gaze).closed > .99);
  assert.equal(timeline.eyes(2.1, { ...gaze, closed: 0 }).closed, 0);
  assert.deepEqual(timeline.eyes(4, gaze), { x: 4, y: 6, closed: 0 });
});

test("a tracked camera projects a subject to centre and leaves screen layers fixed", () => {
  const keys = timeline.followSubject([{ t: 1, x: .25, y: .5, w: .32, h: .3 }], { from: 0, to: 2 });
  const size = { width: 400, height: 200 }, subject = { x: 100, y: 100 };
  const project = (depth: number) => timeline.anchor(timeline.camera(1, keys, size, depth), subject);
  assert.deepEqual(project(0), subject);
  assert.deepEqual(project(1), { x: 200, y: 100 });
  assert.ok(project(.5).x > subject.x && project(.5).x < 200);
  assert.throws(() => timeline.camera(0, [[1, 0, 0, 2], [1, 0, 0, 1]], size), /increasing/);
});
