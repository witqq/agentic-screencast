import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { parseSource, toPitch } from "../../compiler.js";
import { declaredMaterials, sceneSourceInputs } from "../../delivery.js";
import { readPassage } from "../../fragments.js";

function story(t: TestContext, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "sc-fragments-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const root = join(dir, "project");
  mkdirSync(root);
  mkdirSync(join(root, "parts"));
  const write = (name: string, contents: string) => writeFileSync(join(root, name), contents);
  const path = join(root, "story.md");
  write("story.md", '# Story\nlang: en\nvoice: {"engine":"stub"}\n\n' + text);
  return {root, path, write};
}

const scene = "## visit · page\npage: home.html\n\n";
const fragment = (key: string, text: string) => `<!-- fragment: ${key} -->\n${text}\n<!-- /fragment -->\n`;

test("nested parts use the film root, preserve translated moments and expose the inputs used by a preview", async t => {
  const {path, write} = story(t, "{{include: parts/index.md}}");
  write("parts/index.md", "{{include: parts/visit.md}}\n{{include: parts/return.md}}");
  write("parts/visit.md", scene + "@moment start\n{{include: story%20text.md#intro}}\n[ru]\n@moment start\n{{include: story%20text.md#rus}}");
  write("parts/return.md", "## back · page\npage: home.html\npart: Return\nduration: 2");
  write("home.html", "<h1>Home</h1>");
  write("story text.md", [
    "````md", "```", "<!-- fragment: intro -->", "````", "~~~", "~~~ xxx", "<!-- /fragment -->", "~~~",
    "    <!-- fragment: intro -->",
    "  <!-- fragment: intro -->", "![hidden](art.png)", "", "**Look** at ![alt](picture.png) [this](local.md).<!-- secret -->",
    "", "Second.", "   <!-- /fragment -->",
    fragment("rus", "Взгляни.\n\nВторой."), fragment("unused", "{{include: absent.md}}"),
  ].join("\n").replaceAll("\n", "\r\n"));
  const src = parseSource(path, {onlyScene: "visit"});
  assert.deepEqual(src.scenes[0]!.beats, [{moment:"start", text:"Look at this."}, {text:"Second."}]);
  const ru = parseSource(path, {lang:"ru", format:"vertical", recording:true});
  assert.deepEqual(ru.scenes[0]!.beats, [{moment:"start", text:"Взгляни."}, {text:"Второй."}]);
  assert.deepEqual(toPitch(ru).scenes.map(s => [s.id, s.page, s.chapter]), [["visit", "home.html", undefined], ["back", "home.html", "Return"]]);
  const dependencies = ["home.html", "parts/index.md", "parts/return.md", "parts/visit.md", "story text.md"];
  assert.deepEqual(declaredMaterials(src).map(i => i.path).sort(), dependencies);
  const inputs = await sceneSourceInputs(ru, [], {engine:"stub"});
  assert.deepEqual(inputs.filter(i => !("optional" in i)).map(i => i.path).sort(), dependencies);
});

test("only top-level fragment markers supply a page, narration and a recorded line", t => {
  const token = "{{include: text.md#greeting}}";
  const {root, path, write} = story(t, "{{board: text.md#greeting}}\n\n" + scene + token);
  const example = fragment("greeting", "Example only.");
  const actual = fragment("greeting", "Public message.");
  for (const sample of [
    "- ```md\n" + example.replace(/^./gm, "  $&") + "  ```",
    "1. ~~~md\n" + example.replace(/^./gm, "   $&") + "   ~~~",
    "- Example\n\n" + example.replace(/^./gm, "  $&"),
    "<pre>\n" + example + "</pre>",
  ]) {
    write("text.md", sample + "\n\n" + actual);
    const {scenes} = parseSource(path);
    assert.equal(scenes[0]!.fields.body, "Public message.");
    assert.deepEqual(scenes[1]!.beats, [{text:"Public message."}]);
    assert.equal(readPassage(root, token, []), "Public message.");
    write("text.md", sample);
    assert.throws(() => parseSource(path), /Missing fragment greeting/);
  }
});

test("selected prose cannot change the film, add scenes, direct a voice or switch languages", t => {
  const {path, write} = story(t, scene + "{{include: script.md#words}}");
  write("script.md", fragment("words", "duration: 8\n## extra\n# New\n@moment false\n~ secret\n[ru]\n{{board: absent.md#x}}"));
  const src = parseSource(path);
  assert.equal(src.title, "Story");
  assert.deepEqual(src.scenes.map(s => s.fields), [{page:"home.html"}]);
  assert.deepEqual(src.scenes[0]!.beats, [{text:"duration: 8 extra New @moment false ~ secret [ru] {{board: absent.md#x}}"}]);
});

test("a nested text passage preserves paragraphs in a scene and reads as one utterance for a role", t => {
  const token = "{{include: script.md#words}}";
  const {root, path, write} = story(t, scene + token);
  write("script.md", fragment("words", "*Hello!*\n\n{{include: parts/line.md#reply}}"));
  write("parts/line.md", fragment("reply", "**Welcome.** <!-- secret -->"));
  assert.deepEqual(parseSource(path).scenes[0]!.beats, [{text:"Hello!"}, {text:"Welcome."}]);
  assert.equal(readPassage(root, token, []), "Hello! Welcome.");
  assert.throws(() => readPassage(root, "{{include: script.md}}", []), /Select a #key/);
});

test("examples in the scenario and literal fields do not fetch files", t => {
  const {path} = story(t, "## here · slides.chapter\ntitle: Example\nbody: |\n  {{include: absent.md}}\n\n```md\n{{include: absent.md}}\n```");
  const src = parseSource(path);
  assert.equal(src.scenes[0]!.fields.body, "{{include: absent.md}}");
  assert.match(src.scenes[0]!.caption, /absent\.md/);
  assert.equal(src.resolvedInputs, undefined);
});

test("malformed, ambiguous or missing fragments are rejected with the source address", t => {
  const {path, write} = story(t, scene + "{{include: text.md#intro}}");
  for (const [body, error] of [
    [fragment("other", "A"), /Missing fragment/],
    [fragment("intro", "A") + fragment("intro", "B"), /duplicate fragment/],
    [fragment("intro", fragment("sub", "B")), /cannot nest/],
    ["<!-- fragment: intro -->", /unclosed fragment/],
    ["<!-- /fragment -->", /unexpected \/fragment/],
    [fragment("INTRO", "A"), /lowercase key/],
    [fragment("intro", "{{**private**}}"), /data placeholders/],
    [fragment("intro", "{{include: text.md#intro}}"), /Include cycle/],
  ] as const) {
    write("text.md", body);
    assert.throws(() => parseSource(path), (e: Error) => e.message.includes("text.md#intro") && error.test(e.message));
  }
});

test("parts cannot inject film settings, leave the source directory or recurse through a symbolic link", t => {
  const {path, write, root} = story(t, "{{include: parts/visit.md}}");
  write("../outside.md", scene + "Outside");
  symlinkSync(join(root, "..", "outside.md"), join(root, "outside.md"));
  symlinkSync(join(root, "story.md"), join(root, "alias.md"));
  for (const [part, error] of [
    ["voice: {}\n" + scene + "Word", /settings in the main source/],
    [scene + "Word\n# Override", /film title/],
    ["{{include: alias.md}}", /Include cycle/],
    ["{{include: outside.md}}", /outside the source directory/],
    ["{{include: ../outside.md}}", /relative path/],
    ["{{include: %2e%2e/outside.md}}", /relative path/],
    [`{{include: ${path}}}`, /relative path/],
    ["{{include: https://example.org/remote.md}}", /relative path/],
    [scene + "First\n\n" + scene + "Again", /duplicate scene id visit/],
  ] as const) {
    write("parts/visit.md", part);
    assert.throws(() => parseSource(path), error);
  }
});

test("a broken indirect reference stops preflight without changing sources or an existing export", t => {
  const {path, write, root} = story(t, "{{include: parts/visit.md}}");
  write("parts/visit.md", scene + "{{include: text.md#gone}}");
  write("text.md", fragment("kept", "Private."));
  write("demo.mp4", "Prior export");
  write("demo.report.json", "Prior receipt");
  const snapshot = () => [
    readdirSync(root).sort(), readdirSync(join(root, "parts")).sort(),
    ...["story.md", "parts/visit.md", "text.md", "demo.mp4", "demo.report.json"].map(name => readFileSync(join(root, name))),
  ];
  const before = snapshot();
  const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const result = spawnSync(process.execPath, [cli, "build", path, "--preflight", "--out", "demo.mp4"], {
    cwd: root, encoding: "utf8", env: {...process.env, AGENTIC_SCREENCAST_HOME: join(root, "cache")},
  });
  assert.equal(result.status, 2, result.stderr);
  assert.match(JSON.parse(result.stdout).reason, /parts\/visit\.md:4.*text\.md#gone.*Missing fragment/);
  assert.deepEqual(snapshot(), before);
});
