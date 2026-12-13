import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { FFPROBE } from "../../voice/audio.js";

function workspace(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "openai-take-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const loader = new URL("../realtime-fixture.js", import.meta.url);
  const key = join(dir, ".env");
  writeFileSync(key, "OPENAI_API_KEY=test-personal-openai\nCLOUD_KEY=test-other\n");
  writeFileSync(join(dir, "story.md"), [
    "# Film", 'voice: {"engine":"openai","name":"marin"}', "",
    "## intro · slides.number", "values: 1 :: result", "", "Как дела?",
  ].join("\n"));
  const run = (mode = "") => spawnSync(process.execPath, [cli, "build", "--keys-only"], {
    cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, LANG: "en", TEST_TAKE: mode,
      NODE_OPTIONS: "--experimental-loader=" + loader.href },
  });
  const cache = join(dir, ".agentic-screencast/cache");
  return { run, cache, key, requests: () => readFileSync(join(dir, "requests"), "utf8").trim().split("\n") };
}

test("OpenAI reads the selected beat, measures mono 48 kHz audio and reuses it without credentials",
  { skip: process.platform === "win32" }, t => {
    const w = workspace(t);
    const result = w.run();
    assert.equal(result.status, 0, result.stderr);
    const [connection, request] = w.requests();
    assert.deepEqual(JSON.parse(connection), {
      url: "wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini", authorized: true, leaked: false,
    });
    const { type, response } = JSON.parse(request);
    assert.equal(type, "response.create");
    assert.equal(response.input[0].content[0].text, "Как дела?");
    assert.equal(response.audio.output.voice, "marin");
    assert.deepEqual(response.audio.output.format, { type: "audio/pcm", rate: 24000 });
    const wav = join(w.cache, readdirSync(w.cache).find(file => file.endsWith(".wav"))!);
    const info = JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-show_streams", "-of", "json", wav], { encoding: "utf8" }));
    assert.equal(info.streams[0].sample_rate, "48000");
    assert.equal(info.streams[0].channels, 1);
    const meta = readFileSync(wav + ".json", "utf8");
    assert.equal(JSON.parse(meta).duration, 1);
    assert.equal(JSON.parse(meta).usage.outputAudio, 20);
    assert.doesNotMatch(meta + result.stdout + result.stderr + request, /test-personal-openai/);
    unlinkSync(w.key);
    const cached = w.run("disconnect");
    assert.equal(cached.status, 0, cached.stderr);
    assert.equal(w.requests().length, 2);
  });

test("OpenAI refuses a spoken answer, missing transcript, disconnect or incomplete response without caching or retry",
  { skip: process.platform === "win32" }, t => {
    const w = workspace(t);
    for (const [index, mode] of ["answer", "missing", "disconnect", "partial"].entries()) {
      const result = w.run(mode);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, index < 2 ? /Transcript missing or different/ : /No complete recording/);
      assert.deepEqual(readdirSync(w.cache).filter(file => file.includes(".wav")), []);
      assert.equal(w.requests().length, (index + 1) * 2);
    }
  });
