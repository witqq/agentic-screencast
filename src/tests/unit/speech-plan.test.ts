import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseSource } from "../../source.js";
import { speechPlan } from "../../speech-plan.js";
import { PRODUCT_ROOT } from "../../self-hash.js";
import { pronunciationSchema } from "../../schema.js";
import { Ajv2020 } from "ajv/dist/2020.js";

const story = (voice: string, rules: string): string => `# Речь
lang: ru
voice: ${voice}
pronounce: ${rules}

## methods · slides.chapter
title: CanvasStage
body: advance → getSlideRenderId

CanvasStage вызывает advance.

getSlideRenderId возвращает идентификатор.
~ Метод возвращает идентификатор отрисовки.
`;
const voice = '{"engine":"never-invoke-this-engine","name":"check"}';
const rules = { say: { CanvasStage: "канвас стейдж", advance: "эдванс" } };

test("speech preview preserves source beats/captions and bypasses rules for explicit speech", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-speech-plan-"));
  try {
    writeFileSync(join(dir, "rules.json"), JSON.stringify(rules));
    const file = join(dir, "story.md");
    writeFileSync(file, story(voice, "rules.json"));
    const source = parseSource(file);
    const before = JSON.stringify(source);
    const plan = speechPlan(source).scenes[0]!;
    assert.deepEqual(plan.beats.map((b) => b.anchor), ["b1", "b2"]);
    assert.equal(plan.beats[0]!.speech, "канвас стейдж вызывает эдванс.");
    assert.equal(plan.beats[1]!.speech, "Метод возвращает идентификатор отрисовки.");
    assert.deepEqual(plan.beats.map((b) => b.preparation), ["rules", "explicit"]);
    assert.match(plan.beats[0]!.text, /CanvasStage вызывает advance/);
    assert.match(source.scenes[0]!.caption, /getSlideRenderId/);
    assert.equal(JSON.stringify(source), before);
    const overridden = speechPlan(source, { engine: "unused", rules: { say: { advance: "продвинуть" } } }).scenes[0]!;
    assert.equal(overridden.beats[0]!.speech, "CanvasStage вызывает продвинуть.");
    assert.equal(overridden.beats[1]!.speech, plan.beats[1]!.speech);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CLI speech preview needs no engine and writes no paid cache", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-speech-cli-"));
  try {
    const file = join(dir, "story.md");
    writeFileSync(file, story(voice, JSON.stringify(rules)));
    const result = spawnSync(process.execPath, [join(PRODUCT_ROOT, "dist/agentic-screencast.js"),
      "script", file, "--speech", "--json"], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const plan = JSON.parse(result.stdout) as ReturnType<typeof speechPlan>;
    assert.equal(plan.scenes[0]!.beats[0]!.speech, "канвас стейдж вызывает эдванс.");
    const overridden = spawnSync(process.execPath, [join(PRODUCT_ROOT, "dist/agentic-screencast.js"),
      "script", file, "--speech", "--json", "--voice-json", JSON.stringify({ engine: "unused", rules: { say: { advance: "продвинуть" } } })],
      { cwd: dir, encoding: "utf8" });
    assert.equal(overridden.status, 0, overridden.stderr);
    assert.equal((JSON.parse(overridden.stdout) as ReturnType<typeof speechPlan>).scenes[0]!.beats[0]!.speech,
      "CanvasStage вызывает продвинуть.");
    assert.equal(existsSync(join(dir, ".agentic-screencast")), false);
    assert.equal(existsSync(join(dir, ".generated-pitch.json")), false);
    writeFileSync(file, story(voice, JSON.stringify(rules)) + "\n## next · slides.chapter\ntitle: Hidden title\nbody: Hidden body\n\nТеперь ясно.\n");
    const audience = spawnSync(process.execPath, [join(PRODUCT_ROOT, "dist/agentic-screencast.js"),
      "script", file, "--speech", "--audience"], { cwd: dir, encoding: "utf8" });
    assert.equal(audience.status, 0, audience.stderr);
    assert.equal(audience.stdout.trim(), "канвас стейдж вызывает эдванс. Метод возвращает идентификатор отрисовки.\n\nТеперь ясно.");
    const original = spawnSync(process.execPath, [join(PRODUCT_ROOT, "dist/agentic-screencast.js"), "script", file], { cwd: dir, encoding: "utf8" });
    assert.match(original.stdout, /CanvasStage вызывает advance/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a local edit includes the nearest spoken neighbours and respects silent scenes", t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-speech-context-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "draft.md");
  const parts = ["Before", "Start", "", "Changed", "End", "After"];
  writeFileSync(file, ["# Script", "lang: en", ...parts.map((part, i) =>
    "\n## s" + i + " · page\npage: later.html\n" + (part ? "\n" + part : "duration: 2"))].join("\n"));
  const run = (...args: string[]) => spawnSync(process.execPath, [join(PRODUCT_ROOT, "dist/agentic-screencast.js"),
    "script", file, "--speech", "--audience", "--json", "--around", ...args], { cwd: dir, encoding: "utf8" });
  const result = run("s3");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), ["Start", "Changed", "End"]);
  assert.deepEqual(JSON.parse(run("s2").stdout), ["Start", "Changed"]);
  assert.deepEqual(JSON.parse(run("s0").stdout), ["Before", "Start"]);
  assert.equal(run("unknown").status, 2);
  assert.equal(run().status, 2);
});

test("visual context keeps the immediate silent shot and the resolved joins without synthesis", t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-visual-context-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  writeFileSync(join(dir,"story.md"), `# Edit
lang: en
voice: {"engine":"never-invoke-this-engine","cps":10}
flow: auto

## earlier · page
page: earlier.html

Earlier.

## action · page
page: state.html
duration: 4

Look.

## hold · page
page: state.html
part: Next step
duration: 2

## next · page
page: detail.html
speechAt: 0.7
transition: cut

Read.

## later · page
page: later.html

Later.`);
  const run = (...args:string[]) => spawnSync(process.execPath, [join(PRODUCT_ROOT,"dist/agentic-screencast.js"),
    "script", "--visual", "--around", ...args], {cwd:dir, encoding:"utf8"});
  const result = run("hold","--audience");
  assert.equal(result.status,0,result.stderr);
  const {scenes,joins} = JSON.parse(result.stdout);
  assert.deepEqual(scenes.map((s:{id:string}) => s.id), ["action","hold","next"]);
  assert.deepEqual(scenes[1].spans, []);
  assert.equal(joins[0].transition.kind, "whip");
  assert.equal(joins[0].chapter, "Next step");
  assert.equal(joins[0].afterLastBeat, 3.4);
  assert.equal(joins[0].beforeFirstBeat, undefined);
  assert.equal(joins[1].transition.kind, "cut");
  assert.equal(joins[1].beforeFirstBeat, .7);
  assert.equal(joins[1].afterLastBeat, undefined);
  assert.equal(joins[1].review, undefined);
  assert.equal(JSON.parse(run("later").stdout).joins.length,1);
  assert.equal(run("unknown").status,2);
  assert.equal(run("hold","--scene","action").status,2);
  assert.equal(run().status,2);
  assert.equal(existsSync(join(dir,".agentic-screencast")),false);
});

test("pronunciation schema accepts dictionaries and regex pairs with comment metadata", () => {
  const accepts = new Ajv2020({ strict: false }).compile(pronunciationSchema());
  assert.ok(accepts({ ...rules, _: "domain choices", cleanup: [[" +", " "]], order: ["say", "cleanup"] }));
  assert.equal(accepts({ say: { advance: 7 } }), false);
  assert.equal(accepts({ translit: [["a"]] }), false);
});
