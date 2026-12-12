import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { assembleVideo, durationFrames } from "../../assemble.js";
import { takeOverlay } from "../../frame-composition.js";
import { cameraTake } from "../../video-material.js";
import { renderScene } from "../../render.js";

const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static") as string;
const build = resolve(dirname(fileURLToPath(import.meta.url)), "../../build.js");
const entry = resolve(dirname(build), "agentic-screencast.js");

test("frame-aligned durations are stable while a genuine fractional frame is rounded up", () => {
  assert.equal(durationFrames(218 / 25, 25), 218);
  assert.equal(durationFrames(1.001, 25), 26);
});

test("a cropped capture follows retimed clicks and drops automatic cues if a trim removes all actions", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-auto-camera-"));
  try {
    const clip = join(dir, "source.mp4");
    execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=160x160:r=10:d=6", clip]);
    const raw = { trimmed: 0, marks: {}, clicks: [{ t: 4, x: 0.4, y: 0.3 }],
      path: [{ t: 0, x: 0, y: 0.3 }, { t: 5, x: 0.5, y: 0.3 }] };
    const frame = { width: 320, height: 160 };
    const take = cameraTake(clip, raw, { trim: { from: 1 }, fit: { mode: "cover", x: 0.5, y: 0.5 },
      speed: [{ from: 0, to: 2, rate: 2 }, { at: 2, hold: 1.5 }] }, frame);
    const cue = takeOverlay(undefined, take, { size: 0.1 })!.camera![0];
    assert.ok(Math.abs(cue.at - 3.15) < 0.001);
    assert.ok(Math.abs(cue.area![1] + cue.area![3] / 2 - 0.1) < 0.001);
    assert.deepEqual(take!.path!.filter(p => p.t === 1 || p.t === 2.5).map(p => p.x), [0.3, 0.3]);
    const cut = cameraTake(clip, raw, { trim: { from: 5 } }, frame);
    assert.equal(takeOverlay(undefined, cut, {}), undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the author can keep subtitles at the bottom of an editorial composition", async () => {
  const scene = {
    page: "", duration: 2, captionStyle: "subtitle", captionEverywhere: true,
    captionsAt: "bottom", captionPos: "bottom", beatTexts: ["Visible text"], starts: [0], spoken: 2,
    __cinematicMaterial: "proof", __cinematicComposition: "column" as const, __overlayOnly: true,
  };
  const got = await renderScene(scene, { width: 640, height: 360, fps: 10, at: 1,
    probes: [{ t: 1, anchor: { target: "#__sub" } }] });
  assert.ok(got.rects[0].top >= 270, JSON.stringify(got.rects));
});

test("silent exports sample only visible caption text, including cached video layers", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-caption-observation-"));
  try {
    execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=8:d=3", join(dir, "take.mp4")]);
    const demo = {
      frame: { width: 320, height: 180, fps: 8 }, voice: { engine: "stub", cps: 10 },
      audio: false, sound: false, effects: false,
      scenes: ["on", "off"].map(id => ({
        id, kind: "proof", material: { source: "take.mp4" },
        captions: { style: id === "on" ? "subtitle" : "none", everywhere: true },
        beats: [{ text: "Visible words." }],
      })),
    };
    writeFileSync(join(dir, "story.cinematic.json"), JSON.stringify(demo));
    const run = () => {
      const result = spawnSync(process.execPath, [entry, "build", "story.cinematic.json", "--out", "film.mp4"],
        { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") } });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout).scenes;
    };
    const [on, off] = run();
    assert.equal(on.captions.style, "subtitle");
    assert.ok(on.frameObservations.some((sample: { captionText?: string }) => sample.captionText === "Visible words."));
    assert.equal(off.captions.style, "none");
    assert.equal(off.frameObservations?.some((sample: { captionText?: string }) => sample.captionText) ?? false, false);
    const [cached] = run();
    assert.equal(cached.cached, true);
    assert.deepEqual(cached.frameObservations, on.frameObservations);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a frozen camera rejects a flat patch but accepts an equally bright coloured subject", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-frozen-contrast-"));
  try {
    execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=c=0x17212b:s=320x180:r=8:d=2",
      "-vf", "drawbox=x=200:y=60:w=60:h=60:color=blue:t=fill", "-pix_fmt", "yuv420p", join(dir, "take.mp4")]);
    const render = (x: number) => {
      writeFileSync(join(dir, "pitch.json"), JSON.stringify({
        frame: { width: 320, height: 180, fps: 8 }, lang: "en", audio: false,
        scenes: [{ id: "patch", page: "take.mp4", video: true, freezeAt: 0.5, duration: 2, beats: [], caption: "",
          overlay: { camera: [{ at: 0, move: 0.4, hold: 0.8, area: [x / 320, 60 / 180, 60 / 320, 60 / 180] }] } }],
      }));
      return spawnSync(process.execPath, [build, "--pitch", "pitch.json", "--out", "film.mp4"], {
        cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") },
      });
    };
    const vacant = render(40);
    assert.notEqual(vacant.status, 0, "an empty patch must not pass as visual evidence");
    assert.match(vacant.stderr, /patch: camera area .* is nearly empty/);
    const subject = render(200);
    assert.equal(subject.status, 0, subject.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a graded segment keeps its frame budget and a damaged transition receipt is rebuilt", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-grade-"));
  try {
    const seg = join(dir, "source.mp4");
    execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=160x90:r=10:d=2", seg]);
    const options = {
      scenes: [
        { id: "mono", seg, frames: 15, look: { grade: "mono" as const } },
        { id: "colour", seg, frames: 10, transition: { kind: "zoom", duration: 0.6 } },
      ],
      enc: { fps: 10, width: 160, height: 90, crf: 20, preset: "veryfast", pix: "yuv420p" },
      cache: dir, self: "test", out: join(dir, "film.mp4"),
    };
    await assembleVideo(options);
    const receipt = readdirSync(dir).find(name => /^transition-.*\.mp4\.json$/.test(name));
    assert.ok(receipt);
    writeFileSync(join(dir, receipt), "{");
    const result = await assembleVideo(options);
    assert.match(result.transitions[0].renderer, /^(webgl|ffmpeg)$/);
    const pixels = execFileSync(ffmpeg, ["-nostdin", "-v", "error", "-i", options.out, "-vf", "scale=1:1,format=rgb24", "-f", "rawvideo", "-"]);
    assert.equal(pixels.length, 19 * 3);
    assert.ok(Math.abs(pixels[0] - pixels[1]) < 4 && Math.abs(pixels[0] - pixels[2]) < 4, "the opening was graded");
    assert.ok(pixels.at(-3)! > 200 && pixels.at(-2)! < 10, "the final clip kept its own colour");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
