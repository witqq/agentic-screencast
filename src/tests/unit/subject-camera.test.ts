import { test } from "node:test";
import assert from "node:assert/strict";
import { followSubject, poseAt, type CameraKey } from "../../footage.js";

test("a small moving subject gets a bounded push with a wide opening and landing", () => {
  const keys = followSubject([
    { t: 3, x: 0.24, y: 0.58, w: 0.2, h: 0.2 },
    { t: 4, x: 0.48, y: 0.59, w: 0.2, h: 0.2 },
    { t: 5, x: 0.76, y: 0.58, w: 0.2, h: 0.2 },
  ], { from: 1, to: 7 });
  assert.deepEqual(keys[0], [1, 0.5, 0.5, 1]);
  assert.deepEqual(keys.at(-1), [7, 0.5, 0.5, 1]);
  assert.deepEqual(poseAt(keys, 3), { x: 0.24, y: 0.58, zoom: 2.4 });
  assert.ok(poseAt(keys, 5).x > 0.7);
  const left = poseAt(keys, 3.99).x, right = poseAt(keys, 4.01).x;
  assert.ok(right - left > 0.003, "the camera travels through a sample without stopping");
  assert.deepEqual(poseAt(keys, 8), { x: 0.5, y: 0.5, zoom: 1 });
});

test("a bad detection and slight jitter do not displace a steady shot", () => {
  const points = [0.35, 0.351, 0.96, 0.35, 0.349].map((x, i) => ({
    t: 2 + i / 10, x, y: i === 2 ? 0.2 : 0.5, w: i === 2 ? 0.8 : 0.32, h: 0.4,
  }));
  const keys = followSubject(points, { from: 2, to: 2.5 });
  assert.deepEqual(poseAt(keys, 2.2), { x: 0.35, y: 0.5, zoom: 2 });
  assert.deepEqual(poseAt(keys, 2.5), { x: 0.35, y: 0.5, zoom: 2 });
});

test("a tall subject fits vertically and a missing track stays wide", () => {
  const keys = followSubject([{ t: 1, x: 0.12, y: 0.5, w: 0.1, h: 0.6 }], { from: 0, to: 2 });
  assert.deepEqual(poseAt(keys, 1), { x: 1 / 3, y: 0.5, zoom: 1.5 });
  assert.deepEqual(followSubject([], { from: 1, to: 3 }), [[1, 0.5, 0.5, 1], [3, 0.5, 0.5, 1]]);
});

test("a manually edited path eases into the first move and holds outside its interval", () => {
  const keys: CameraKey[] = [[1, 0.5, 0.5, 1], [3, 0.25, 0.75, 2]];
  assert.deepEqual(poseAt(keys, 0), { x: 0.5, y: 0.5, zoom: 1 });
  assert.deepEqual(poseAt(keys, 2), { x: 0.375, y: 0.625, zoom: 1.5 });
  assert.ok(poseAt(keys, 1.5).zoom < 1.25);
  assert.deepEqual(poseAt(keys, 4), { x: 0.25, y: 0.75, zoom: 2 });
});
