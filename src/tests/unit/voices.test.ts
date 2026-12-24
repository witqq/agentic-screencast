import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { childFailure } from "../support.js";
import type { voiceCatalog } from "../../voice/builtin.js";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));

function workspace(t: TestContext, command = "voices") {
  const dir = mkdtempSync(join(tmpdir(), "sc-voices-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, command, ...(command === "build" ? ["--check"] : []), ...args], {
    cwd: dir, encoding: "utf8", timeout: 15_000,
    env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, LANG: "en_US.UTF-8" },
  });
  const json = (...args: string[]) => {
    const result = run(...args);
    assert.equal(result.status, 0, childFailure(result));
    return JSON.parse(result.stdout);
  };
  return { dir, run, json };
}

test("plan identifies OpenAI network synthesis without credentials and rejects invalid settings", t => {
  const { dir, run, json } = workspace(t, "build");
  writeFileSync(join(dir, "story.md"), [
    "# Trip", 'voice: {"engine":"openai","name":"marin","pitch":-2}', "",
    "## stop · slides.number", "values: 1 :: stop", "", "One stop.",
  ].join("\n"));
  const plan = json("story.md", "--narration", "spoken");
  assert.deepEqual(plan.voice, {
    engine: "openai", name: "marin", model: "gpt-live-1.2", execution: "network", pitch: -2,
  });
  assert.equal(plan.requiresPaidFlag,true);
  for (const settings of [{}, { name: "unknown" }, { name: "marin", api_key: "private-value" },
    {name:"marin",model:null}, {name:"marin",model:"unknown"}, {name:"senda",model:"gpt-live-1.1"}]) {
    const result = run("story.md", "--voice-json", JSON.stringify({ engine: "openai", ...settings }));
    assert.equal(result.status, 2, childFailure(result));
    assert.match(result.stderr, /OpenAI/);
    assert.doesNotMatch(result.stdout + result.stderr, /private-value/);
  }
});

test("voices --all groups names by engine and distinguishes network setup from local choices without a key", t => {
  const { json: list } = workspace(t);
  const catalog: Awaited<ReturnType<typeof voiceCatalog>> = list("--all");
  const engines = Object.fromEntries(catalog.map(entry => [entry.engine, entry]));
  const setup = process.platform !== "win32";
  const openai = list("--engine", "openai");
  assert.ok(openai.includes("marin"));
  assert.ok(openai.includes("willow") && openai.includes("senda"));
  assert.deepEqual(engines.openai, { engine: "openai", voices: openai, execution: "network", setup });
  const speechkit = list();
  assert.ok(speechkit.includes("kuznetsov"));
  assert.deepEqual(engines.speechkit, { engine: "speechkit", voices: speechkit, execution: "network", setup });
  for (const engine of ["stub", "recorded", "say", "piper"]) {
    assert.equal(engines[engine].execution, "local");
    assert.equal(engines[engine].setup, false);
  }
  assert.deepEqual(engines.stub.voices, ["nullvoice"]);
});

test("only an explicit single-engine listing runs the external voices command", t => {
  const { dir, run, json: list } = workspace(t);
  const engine = "node external.mjs";
  writeFileSync(join(dir, "external.mjs"), `
    import { writeFileSync } from "node:fs";
    writeFileSync("ran", "yes");
    console.log(JSON.stringify([process.argv[2]]));
  `);
  const voice = JSON.stringify({ engine });
  for (const args of [
    ["--setup", engine], ["--all", "--engine", engine], ["--engine", engine, "--port", "0"],
    ["--voice-json", voice, "--setup", "openai"], ["--engine", "stub", "--voice-json", voice],
    ["--voice-json", voice, "--voice-json", voice], ["--voice-json", '{"engine":["node external.mjs"]}'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, childFailure(result));
    assert.equal(existsSync(join(dir, "ran")), false);
  }
  assert.deepEqual(list("--voice-json", voice), ["voices"]);
  assert.deepEqual(list("--engine", engine), ["voices"]);
});

test("invalid setup options and malformed JSON fail without printing arguments or a setup URL", t => {
  const { run } = workspace(t);
  for (const args of [
    ["--setup"], ["--setup", "private-value"], ["--setup", "openai", "--key", "private-value"],
    ["--setup", "speechkit", "--port", "65536"], ["--setup", "openai", "--port", "1.5"],
    ["--setup", "openai", "--port"], ["--voice-json", "private-value"],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, childFailure(result));
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private-value|127\.0\.0\.1|SyntaxError/);
  }
});
