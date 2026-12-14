import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import test from "node:test";
import { fingerprint, voiceKey } from "../../voice/index.js";

const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;
const ffprobe = createRequire(import.meta.url)("@ffprobe-installer/ffprobe").path as string;
const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), "../../tests/probe.js");

function duration(path: string): number {
  return Number(execFileSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8" }).trim());
}

function rms(path: string, at: number): number {
  const result = spawnSync(ffmpeg, ["-ss", String(at), "-t", "0.2", "-i", path, "-map", "0:a:0", "-af", "astats", "-f", "null", "-"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return Number(/RMS level dB:\s*(-?[\d.]+)/.exec(result.stderr)?.[1]);
}

test("measured speech recompiles clip speed instead of retaining the draft timing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-measured-"));
  try {
    const clip = join(dir, "take.mp4");
    execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=10:duration=6", "-pix_fmt", "yuv420p", clip]);
    const voice = { engine: "stub", name: "silent", cps: 10 };
    const beats = [{ text: "Сначала исходное состояние." }, { text: "Затем доказанный результат." }];
    const film = {
      genre: "product-demo",
      direction: "product-cinema", voice, frame: { width: 320, height: 180, fps: 10 },
      scenes: [{
        id: "scene", kind: "proof",
        material: {
          source: "take.mp4", marks: { opening: 0, changed: 1, finished: 5 },
          targets: { opening: { area: [0.1, 0.1, 0.5, 0.5] }, finished: { area: [0.3, 0.2, 0.5, 0.5] } },
        },
        beats: beats.map((beat, index) => ({ ...beat, target: index === 0 ? "opening" : "finished",
          mark: index === 0 ? "@opening" : "@finished", moment: index === 0 ? "begin" : "answer" })),
      }],
    };
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(film));
    const home = join(dir, ".home");
    const env = { ...process.env, AGENTIC_SCREENCAST_HOME: home };
    const first = spawnSync("node", [ENTRY, "build","--details", "--source", source, "--out", join(dir, "first.mp4")], { cwd: dir, env, encoding: "utf8" });
    assert.equal(first.status, 0, first.stderr);
    const cache = join(home, "cache");
    const spoken: number[] = [];
    for (const beat of beats) {
      const key = voiceKey(beat.text, voice, await fingerprint(beat.text, voice));
      const wav = join(cache, `${key}.wav`);
      execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "4", "-ar", "48000", "-ac", "1", wav]);
      spoken.push(duration(wav));
    }
    const before = new Set(readdirSync(cache).filter(name => name.startsWith("speed-") && name.endsWith(".mp4")));
    const second = spawnSync("node", [ENTRY, "build","--details", "--source", source, "--out", join(dir, "second.mp4")], { cwd: dir, env, encoding: "utf8" });
    assert.equal(second.status, 0, second.stderr);
    const after = readdirSync(cache).filter(name => name.startsWith("speed-") && name.endsWith(".mp4") && !before.has(name));
    assert.equal(after.length, 1, "the measured speech did not produce a new clip timing");
    const retimed = duration(join(dir, "second.mp4"));
    const expected = spoken.reduce((sum, value) => sum + value, 0) + 0.4;
    const report = JSON.parse(readFileSync(join(dir, "second.report.json"), "utf8"));
    assert.ok(Math.abs(retimed - expected) < 0.25, `clip speed retained the draft event times: ${retimed} instead of ${expected}; ${JSON.stringify(report.scenes)}; ${JSON.stringify(report.beats)}`);
    assert.ok(report.scenes.length > 0);
    assert.equal(report.stills.find((still: { note?: string }) => still.note === "result")?.time, Number((spoken[0]! + 1.5).toFixed(3)),
      "the result still is taken after the semantic result appears, not before it");
    const accent = rms(join(dir, "second.mp4"), spoken[0]!);
    const beforeAccent = rms(join(dir, "second.mp4"), spoken[0]! - 0.5);
    assert.ok(accent > beforeAccent + 2, `the action accent did not move to the measured action cue: ${beforeAccent} -> ${accent}`);
    const frame = (at: string, measured: boolean) => {
      const preview = spawnSync(process.execPath, [ENTRY, "frames", "--source", source, "--scene", "scene", "--at", at,
        ...(measured ? ["--timing-from", "second.mp4"] : []), "--out", "preview.png"], { cwd: dir, env, encoding: "utf8" });
      assert.equal(preview.status, 0, preview.stderr);
      return JSON.parse(preview.stdout).frames[0];
    };
    const draft = frame("result", false);
    assert.equal(draft.timing, "estimated");
    assert.equal(draft.sourceTimebase, "retimed-clip");
    assert.notEqual(draft.at, spoken[0]);
    for (const at of ["result", "@answer", "@finished"]) {
      const extracted = frame(at, true);
      assert.equal(extracted.imageSource, "export");
      assert.equal(extracted.frame, 40);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("clip sequences build through default and explicit targeted seams", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-clip-seams-"));
  try {
    execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=10:duration=8", "-pix_fmt", "yuv420p", join(dir, "take.mp4")]);
    const scene = (id: string, direction: string, seam?: string) => ({
      id, kind: "proof", direction, ...(seam ? { seam } : {}),
      material: { source: "take.mp4", targets: { outcome: { area: [0.2, 0.2, 0.6, 0.6] } } },
      beats: [{ text: "Продолжаем тот же результат.", target: "outcome", motion: "inspect" }],
    });
    const film = {
      genre: "product-demo", direction: "product-cinema",
      voice: { engine: "stub", name: "silent", cps: 10 }, frame: { width: 320, height: 180, fps: 10 },
      scenes: [
        scene("first", "product-cinema"),
        scene("second", "product-cinema", "reveal"),
        scene("third", "pitch"),
        scene("fourth", "pitch", "continuity"),
        scene("fifth", "technical"),
      ],
    };
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(film));
    const result = spawnSync("node", [ENTRY, "build","--details", "--source", source, "--out", join(dir, "delivery", "film.mp4")], {
      cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") },
    });
    assert.equal(result.status, 0, result.stderr.slice(-1200));
    const report = JSON.parse(readFileSync(join(dir, "delivery", "film.report.json"), "utf8"));
    assert.deepEqual(report.transitions.map((transition: { kind: string }) => transition.kind), ["mask", "zoom", "push", "zoom"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
