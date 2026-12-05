import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FFMPEG } from "../../voice/audio.js";
import { recordingPath } from "../../voice/recorded.js";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));

function tone(file: string, hz: number) {
  execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
    `sine=frequency=${hz}:duration=0.6`, file]);
}

test("delivery checks the transition recording and the page selected for this format", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-delivery-inputs-"));
  const options = { cwd: dir, encoding: "utf8" as const, env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } };
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], options);
  try {
    writeFileSync(join(dir, "story.md"), '# Selection\nlang: en\nvoice: {"engine":"stub"}\nframe: {"width":320,"height":180,"fps":10}\n\n## first · page\npage: wide.html\npageVertical: phone.html\nduration: 1\n\n## next · page\npage: wide.html\nduration: 1\ntransition: {"kind":"cut","sound":"hit.wav"}\n');
    writeFileSync(join(dir, "wide.html"), "<h1>Wide</h1>");
    writeFileSync(join(dir, "phone.html"), "<h1>Phone</h1>");
    tone(join(dir, "hit.wav"), 330);
    const build = run("build", "--out", "demo.mp4");
    assert.equal(build.status, 0, build.stderr);
    writeFileSync(join(dir, "phone.html"), "<h1>New phone page</h1>");
    const current = run("delivery", "--out", "demo.mp4");
    assert.equal(current.status, 0, current.stderr);
    tone(join(dir, "hit.wav"), 660);
    const stale = run("delivery", "--out", "demo.mp4");
    assert.equal(stale.status, 1, stale.stderr);
    assert.match(stale.stderr, /Changed scene input: hit\.wav/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test("a single-scene render and key preview need only that scene's recording", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-partial-recording-"));
  const voice = { engine: "recorded", dir };
  try {
    writeFileSync(join(dir, "story.md"), `# Recording\nlang: en\nvoice: ${JSON.stringify(voice)}\nframe: {"width":320,"height":180,"fps":10}\n\n## ready · page\npage: page.html\n\nFirst beat.\n\n## later · page\npage: page.html\n\nSecond beat.\n`);
    writeFileSync(join(dir, "page.html"), "<h1>Demo</h1>");
    tone(recordingPath("First beat.", voice), 330);
    for (const flags of [["--keys-only"], []]) {
      const result = spawnSync(process.execPath, [cli, "build", "--only", "ready", "--out", "preview.mp4", ...flags],
        { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } });
      assert.equal(result.status, 0, result.stderr);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
