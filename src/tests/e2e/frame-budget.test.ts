import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { assembleVideo, muxVideo } from "../../assemble.js";
import { renderScene } from "../../render.js";
const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static") as string;
const ffprobe = require("@ffprobe-installer/ffprobe").path as string;
const enc = { fps: 25, width: 64, height: 64, crf: 20, preset: "veryfast", pix: "yuv420p" };
function count(file: string): number {
  return Number(execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-count_frames",
    "-show_entries", "stream=nb_read_frames", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" }).trim());
}
function clip(file: string, frames: number): void {
  execFileSync(ffmpeg, ["-nostdin", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=64x64:r=25",
    "-frames:v", String(frames), "-c:v", "libx264", "-preset", enc.preset, "-crf", String(enc.crf), file]);
}
test("render consumes the integer budget instead of rounding seconds twice", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-budget-"));
  try {
    writeFileSync(join(dir, "page.html"), "<html><body>Frame budget</body></html>");
    assert.equal(Math.ceil((7 / 25) * 25), 8);
    const got = await renderScene({ page: "page.html", __src: dir, duration: 7 / 25, __frames: 7 },
      { fps: 25, width: 64, height: 64 });
    assert.equal(got.frames, 7);
    assert.equal(got.shots.length, 7);
    assert.equal(got.shots.at(-1)!.f, 6);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("cut and plain assembly trim legacy surplus, reuse exact segments, reject deficits", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-assembly-"));
  try {
    const cache = join(dir, "cache"); mkdirSync(cache);
    const extra = join(dir, "extra.mp4"), exact = join(dir, "exact.mp4");
    clip(extra, 8); clip(exact, 5);
    const original = readFileSync(extra);
    for (const cut of [false, true]) {
      const out = join(dir, `film-${cut}.mp4`);
      await assembleVideo({ cache, enc, self: "test", out,
        scenes: [{ id: "a", seg: extra, frames: 7 }, { id: "b", seg: exact, frames: 5,
          ...(cut ? { transition: { kind: "cut", duration: 0 } } : {}) }] });
      assert.equal(count(out), 12);
    }
    assert.deepEqual(readFileSync(extra), original, "source cache remains intact");
    await assert.rejects(assembleVideo({ cache, enc, self: "test", out: join(dir, "bad.mp4"),
      scenes: [{ id: "short", seg: exact, frames: 6 }] }), /requires 6 frames.*contains 5/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("final mux keeps B-frames even when audio ends slightly earlier", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-mux-"));
  try {
    const video = join(dir, "video.mp4"), audio = join(dir, "audio.wav"), out = join(dir, "film.mp4");
    clip(video, 499);
    execFileSync(ffmpeg, ["-nostdin", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=r=48000",
      "-t", String(495 / 25), audio]);
    muxVideo(video, audio, out, "192k");
    assert.equal(count(out), 499);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("build preserves its rounded frame plan in silent and cut-only assembly routes", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-build-budget-"));
  try {
    const entry = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "agentic-screencast.js");
    for (const cut of [false, true]) {
      writeFileSync(join(dir, "story.md"), `# Frame plan
lang: en
voice: {"engine":"stub","name":"silent"}
audio: false
tail: 0
frame: {"width":64,"height":64,"fps":25,"scale":1}

## first · slides.hero
title: A
duration: 0.27
fade: none

## second · slides.hero
title: B
duration: 0.19
fade: none
${cut ? "transition: cut" : ""}
`);
      const run = spawnSync("node", [entry, "build","--details", "--source", "story.md", "--out", "film.mp4"],
        { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } });
      assert.equal(run.status, 0, run.stderr);
      const report = JSON.parse(run.stdout) as { scenes: Array<{ frames: number }>;
        audit: { expected: { frames: number }; measured: { video: { frames: number } }; issues: unknown[] } };
      assert.deepEqual(report.scenes.map(s => s.frames), [7, 5]);
      assert.equal(report.audit.expected.frames, 12);
      assert.equal(report.audit.measured.video.frames, 12);
      assert.deepEqual(report.audit.issues, []);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
