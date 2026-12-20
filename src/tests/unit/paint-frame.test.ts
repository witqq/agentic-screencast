import assert from "node:assert/strict";
import { test } from "node:test";
import { paintFrame, type FrameGeometry } from "../../footage.js";

test("layers get the clamped screen focus and leave the caller's paint intact even on failure", () => {
  const stack: string[] = [];
  const ctx = {
    fillStyle: "navy",
    save() { stack.push(this.fillStyle); },
    restore() { this.fillStyle = stack.pop()!; },
    beginPath() {},
    fillRect() {},
    drawImage() {},
  };
  const view = { width: 100, height: 200, background: "black" };
  const image = { width: 200, height: 100 };
  const seen: { colour: string; geometry: FrameGeometry }[] = [];
  assert.throws(() => paintFrame(ctx, image, { x: 0.9, y: 0.25, zoom: 2 }, view, [
    c => { c.fillStyle = "red"; },
    (c, geometry) => {
      seen.push({ colour: c.fillStyle, geometry });
      c.fillStyle = "green";
      throw new Error("Missing artwork");
    },
  ]), /Missing artwork/);
  assert.deepEqual(seen, [{ colour: "navy", geometry: { x: 80, y: 100, left: -100, top: 75, w: 200, h: 100 } }]);
  assert.equal(ctx.fillStyle, "navy");
});
