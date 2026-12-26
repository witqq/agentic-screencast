import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { compose, readFrames } from "../../footage.js";
import { ff } from "../../voice/audio.js";

function workspace(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "footage $HOME (test) "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const format = { width: 32, height: 18, fps: 10 };

test("a cut between timestamps retains the active picture and the source clock after a delayed video start", async t => {
  const input = join(workspace(t), "delayed.mkv");
  // Ten luma units per picture, with four tenths of a second of audio lead-in.
  ff(["-itsoffset", "0.4", "-f", "lavfi", "-i", "nullsrc=s=32x18:r=10:d=2,geq=lum='16+N*10':cb=128:cr=128",
    "-f", "lavfi", "-i", "sine=f=660:d=2.5", "-map", "0:v", "-map", "1:a",
    "-c:v", "ffv1", "-c:a", "pcm_s16le", "-fps_mode", "passthrough", input]);
  const shot = { ...format, videoOffset: 0.4, from: 0.58, to: 1.58, seconds: 1, count: 10 };
  const frames: Buffer[] = [];
  for await (const frame of readFrames(input, shot)) frames.push(frame);
  // Convert the decoded full-range grey level back into the original frame number.
  const number = (frame: Buffer) => Math.round(frame[0] * 219 / 2550);
  assert.deepEqual(frames.map(number), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  const end: number[] = [];
  for await (const frame of readFrames(input, { ...shot, fps: 30, from: 1.97, to: 2, seconds: 0.03, count: 1 }))
    end.push(number(frame));
  assert.deepEqual(end, [19]);
  const fast: number[] = [];
  for await (const frame of readFrames(input, { ...shot, seconds: 0.5, count: 5 })) fast.push(number(frame));
  assert.deepEqual(fast, [5, 7, 9, 11, 13]);
  await assert.rejects(async () => {
    for await (const _ of readFrames(input, { ...shot, from: 1.5, to: 2.5 })) { /* consume to EOF */ }
  }, /Incomplete shot/);
});

for (const seconds of [0.5, 1.5]) {
  test(`a one-second shot retimed to ${seconds}s reaches the last video picture but cannot borrow the audio tail`, async t => {
    const input = join(workspace(t), "variable.mkv");
    // The video starts at 0.4s and lasts 2s. Picture 16 is absent, so 15 stays visible for 0.2s.
    ff(["-itsoffset", "0.4", "-f", "lavfi", "-i", "nullsrc=s=32x18:r=10:d=2,geq=lum='16+N*10':cb=128:cr=128",
      "-f", "lavfi", "-i", "sine=f=660:d=3", "-map", "0:v", "-map", "1:a", "-vf", "select='not(eq(n,16))'",
      "-c:v", "ffv1", "-c:a", "pcm_s16le", "-fps_mode", "passthrough", input]);
    async function sample(from: number) {
      const frames: number[] = [];
      const shot = { ...format, videoOffset: 0.4, from, to: from + 1, fps: 30, seconds, count: 30 * seconds };
      for await (const frame of readFrames(input, shot)) frames.push(Math.round(frame[0] * 219 / 2550));
      return frames;
    }
    const frames = await sample(1);
    assert.equal(frames.length, 30 * seconds);
    assert.equal(frames[Math.round(frames.length * 0.6)], 15);
    assert.equal(frames.at(-1), 19);
    await assert.rejects(sample(1.5), /Incomplete shot/);
  });
}

test("a streamed composition mixes local accents and preserves the graded picture in a new MP4", async t => {
  const scratch = workspace(t);
  const input = join(scratch, "red.mkv"), file = join(scratch, "cue.wav"), output = join(scratch, "cut.mp4");
  ff(["-f", "lavfi", "-i", "color=red:s=64x36:r=10:d=1", "-c:v", "ffv1", input]);
  ff(["-f", "lavfi", "-i", "sine=f=550:d=0.6", file]);
  const shot = { ...format, from: 0, to: 1, seconds: 1, count: 10 };
  const options = { ...format, scratch, output, total: 1, hits: [{ at: 0.5, length: 0.3, strength: 1 }],
    frames: readFrames(input, { ...shot, filter: "hue=s=0" }),
    sound: { beats: [], speech: [], sfx: [{ file, at: 0.2 }] } };
  const result = await compose(options);
  assert.equal(result.count, 10);
  assert.deepEqual(result.accents, [0.2]);
  assert.ok(result.mix && Math.abs(result.mix.measured + 15) < 1);
  assert.ok(result.finish.truePeak !== null && result.finish.truePeak <= -1);
  await assert.rejects(compose(options), /already exists/);
  const frames: Buffer[] = [];
  for await (const frame of readFrames(output, shot)) frames.push(frame);
  assert.equal(frames.length, 10);
  // Red at zero saturation has BT.601 luma 0.299 × 255. A single corner
  // pixel can differ by several levels after scaling and the YUV round trip.
  const grey = Math.round(0.299 * 255);
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i += 4) {
      assert.equal(frame[i + 3], 255);
      const rgb = frame.subarray(i, i + 3);
      assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 5, `unexpected tint: ${rgb.join(",")}`);
      assert.ok(rgb.every(channel => Math.abs(channel - grey) <= 5), `expected grey, got ${rgb.join(",")}`);
    }
  }
});

test("a truncated stream or invalid frame fails without leaving an MP4", async t => {
  const scratch = workspace(t), output = join(scratch, "incomplete.mp4");
  const options = { ...format, total: 1, scratch, output, sound: { speech: [], beats: [], sfx: [] } };
  await assert.rejects(compose({ ...options, frames: [Buffer.alloc(32 * 18 * 4)] }), /number of submitted frames/);
  await assert.rejects(compose({ ...options, frames: [Buffer.alloc(42)] }), /Invalid frame shape/);
  assert.equal(existsSync(output), false);
});
