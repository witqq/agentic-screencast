import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));

function workspace(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "sc-build-entry-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return {
    dir,
    file: (name: string, text: string) => writeFileSync(join(dir, name), text),
    run: (...args: string[]) => spawnSync(process.execPath, [entry, ...args], {
      cwd: dir, encoding: "utf8",
      env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache-home"),
        AGENTIC_SCREENCAST_FILM_LANG: "", AGENTIC_SCREENCAST_FILM_FORMAT: "", LANG: "en_US.UTF-8", CLOUD_KEY: "" },
    }),
    files: () => readdirSync(dir).sort(),
  };
}

const scene = [
  "## overview · slides.number",
  "values: 1 :: value",
  "",
  "Один результат.",
  "[en]",
  "One result.",
].join("\n");

test("plan resolves the localized voice and an explicit override without producing build files", t => {
  const w = workspace(t);
  w.file("story.md", [
    "# Summary", "lang: ru",
    'voice: {"engine":"stub","name":"nullvoice"}',
    'voice.en: {"engine":"speechkit","name":"john","key_env":"SC_TEST_KEY"}',
    "", scene,
  ].join("\n"));
  const localized = w.run("plan", "story.md", "--lang", "en", "--format", "vertical", "--only", "overview", "--narration", "spoken");
  assert.equal(localized.status, 0, localized.stderr);
  const plan = JSON.parse(localized.stdout);
  assert.equal(plan.lang, "en");
  assert.match(plan.storyReview, /script --speech --audience/);
  assert.ok(!localized.stdout.includes("One result."), "a plan must not echo the narration");
  assert.equal(plan.format, "vertical");
  assert.deepEqual(plan.voice, { engine: "speechkit", name: "john", lang: "ru-RU", speed: "1", execution: "network" });
  assert.deepEqual(plan.scenes, [{ id: "overview", provider: "slides", kind: "number", beats: 1 }]);
  const overridden = w.run("plan", "story.md", "--lang", "en", "--narration", "silent",
    "--voice-json", '{"engine":"stub","name":"explicit"}');
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.equal(JSON.parse(overridden.stdout).storyReview, undefined);
  assert.deepEqual(JSON.parse(overridden.stdout).voice, { engine: "stub", name: "explicit", execution: "local" });
  assert.deepEqual(w.files(), ["story.md"]);
});

test("the spoken plan distinguishes effective voice settings and stops with unresolved audio", t => {
  const w = workspace(t);
  w.file("story.md", ["# Film", "", "## overview · slides.number", "values: 1 :: result", "", "One result."].join("\n"));
  const options = ["story.md", "--narration", "spoken", "--voice-json"];
  const english = w.run("plan", ...options, '{"engine":"speechkit","name":"john","lang":"en-US","speed":0.65,"pitch":2}');
  assert.equal(english.status, 0, english.stderr);
  assert.deepEqual(JSON.parse(english.stdout).voice,
    { engine: "speechkit", name: "john", lang: "en-US", speed: "0.65", pitch: 2, execution: "network" });
  const system = w.run("plan", ...options, '{"engine":"say"}');
  assert.equal(system.status, 0, system.stderr);
  assert.deepEqual(JSON.parse(system.stdout).voice, { engine: "say", name: "Milena", execution: "local" });
  for (const command of ["plan", "build"]) {
    for (const voice of [{ engine: "speechkit" }, { engine: "speechkit", name: 42 }, { engine: "recorded" }]) {
      const result = w.run(command, ...options, JSON.stringify(voice));
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, voice.engine === "recorded" ? /нет записи реплики «One result/ : /SpeechKit needs a non-empty voice name/);
      assert.deepEqual(w.files(), ["story.md"]);
    }
  }
});

test("plan with a used external provider stops without running its kinds command", t => {
  const w = workspace(t);
  w.file("provider.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("provider-ran","1"); process.exit(1);');
  w.file("story.md", [
    "# Summary", 'providers: {"custom":"node provider.mjs"}', "",
    "## overview · custom", "", "One result.",
  ].join("\n"));
  const result = w.run("plan", "story.md");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /read-only plan cannot inspect external scene provider custom/);
  assert.deepEqual(w.files(), ["provider.mjs", "story.md"]);
});

test("incompatible narration stops Markdown, keys-only and pitch/deck builds before files or provider calls", t => {
  const w = workspace(t);
  w.file("provider.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("provider-ran","1"); process.exit(1);');
  w.file("story.md", [
    "# Summary", 'voice: {"engine":"node provider.mjs"}',
    'providers: {"custom":"node provider.mjs"}', "",
    "## overview · custom", "", "One result.",
  ].join("\n"));
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "overview", beats: [{ text: "One result." }] }] }));
  w.file("deck.json", JSON.stringify({ slides: [] }));
  const files = w.files();

  for (const [args, message] of [
    [["build", "story.md", "--narration", "silent"], /silent export needs the stub voice/],
    [["build", "story.md", "--keys-only", "--narration", "silent"], /silent export needs the stub voice/],
    [["build", "--deck", "deck.json", "--pitch", "pitch.json", "--narration", "silent", "--engine", "node provider.mjs"],
      /silent export needs the stub voice/],
    [["build", "--pitch", "pitch.json", "--narration", "spoken"], /spoken export needs a real voice/],
    [["build", "story.md", "--narration"], /--narration expects a value/],
    [["build", "story.md", "--narration", "silent", "--voice-json", '{"engine":"stub"}', "--keys-only", "--only", "absent"],
      /no scene.*absent/i],
    [["build", "--pitch", "pitch.json", "--engine", "node provider.mjs", "--keys-only", "--only"],
      /--only expects a value/],
    [["build", "story.md", "--format", "invalid", "--keys-only"], /format: unknown.*invalid/i],
  ] as const) {
    const result = w.run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(w.files(), files);
  }
});

test("pitch plans distinguish an export from a cache operation and include the actual frame", t => {
  const w = workspace(t);
  w.file("pitch.json", JSON.stringify({ lang: "ru", frame: { width: 540, height: 960 },
    scenes: [{ id: "overview", beats: [] }, { id: "details", beats: [] }] }));
  const render = w.run("plan", "--pitch", "pitch.json", "--lang", "en", "--only", "details", "--code-style", "--out", "selected.mp4");
  assert.equal(render.status, 0, render.stderr);
  assert.deepEqual(JSON.parse(render.stdout), {
    action: "export", out: join(w.dir, "selected.mp4"), codeStyle: true, pitch: join(w.dir, "pitch.json"),
    deck: null, lang: "en", width: 540, height: 960, format: "vertical", narration: null, audio: true,
    voice: {engine:"stub",name:"nullvoice",execution:"local"}, captions: {style:"bar",everywhere:false,srt:false}, scenes: [{id:"details",beats:0}],
  });
  const keys = w.run("plan", "--pitch", "pitch.json", "--keys-only", "--out", "selected.mp4");
  assert.equal(keys.status, 0, keys.stderr);
  assert.equal(JSON.parse(keys.stdout).action, "keys-only");
  assert.equal(JSON.parse(keys.stdout).out, null);
  const missing = w.run("plan", "--pitch", "pitch.json", "--lang", "en", "--deck", "missing.json");
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /slide.*file not found: missing\.json/i);
  assert.deepEqual(w.files(), ["pitch.json"]);
});

test("silent plans explicitly disable the exported audio even with authored music", t => {
  const w = workspace(t);
  w.file("music.wav", "existence only: planning must not decode this");
  const source = ["# Film", 'music: {"file":"music.wav","bpm":120}', "", scene.split("\n[en]")[0]].join("\n");
  w.file("story.md", source);
  const files = w.files();
  for (const story of [source, source.replace("values: 1 :: value", "values: 1 :: value\nmusic: stop")]) {
    w.file("story.md", story);
    const result = w.run("plan", "story.md", "--narration", "silent");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).audio, false);
    assert.deepEqual(w.files(), files);
  }
});

test("the legacy deck follows preflight and yields one machine-readable build result", t => {
  const w = workspace(t);
  w.file("deck.json", JSON.stringify({ slides: [{ id: "a", kind: "number", values: [{ value: "1", label: "one" }] }] }));
  const args = ["--pitch", "pitch.json", "--deck", "deck.json", "--narration", "silent", "--keys-only"];
  for (const pitch of [{}, { scenes: [] }]) {
    w.file("pitch.json", JSON.stringify(pitch));
    for (const command of ["plan", "build"]) {
      const result = w.run(command, ...args);
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /film needs at least one scene/);
      assert.deepEqual(w.files(), ["deck.json", "pitch.json"]);
    }
  }
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "a", page: "slides/a.html", beats: [{ text: "One." }], caption: "One." }] }));
  const plan = w.run("plan", ...args);
  assert.equal(plan.status, 0, plan.stderr);
  assert.deepEqual(w.files(), ["deck.json", "pitch.json"]);
  const build = w.run("build", ...args);
  assert.equal(build.status, 0, build.stderr);
  assert.equal(JSON.parse(build.stdout).keys[0].id, "a");
  assert.match(readFileSync(join(w.dir, "slides/a.html"), "utf8"), /one/);
  const slides = w.run("slides", "--deck", "deck.json", "--out", "only-slides");
  assert.equal(slides.status, 0, slides.stderr);
  assert.equal(JSON.parse(slides.stdout).built, 1);
});

test("malformed selected pitch scenes stop before deck generation or voice probe", t => {
  const w = workspace(t);
  w.file("deck.json", JSON.stringify({ slides: [{ id: "a", kind: "number", values: [{ value: "1", label: "one" }] }] }));
  w.file("driver.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("voice-probe","1"); process.exit(1);');
  const first = { id: "a", page: "slides/a.html", beats: [{ text: "One." }] };
  for (const [invalid, error] of [
    [{ id: "b" }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [null] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "Two.", speech: 42 }] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "Two.", speech: " " }] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "" }] }, /scene.*b.*needs a beats array/],
    [null, /scene 2 needs an id/],
  ] as const) {
    w.file("pitch.json", JSON.stringify({ scenes: [first, invalid] }));
    for (const command of ["plan", "build"]) {
      const result = w.run(command, "--pitch", "pitch.json", "--deck", "deck.json", "--keys-only",
        "--narration", "spoken", "--engine", "node driver.mjs");
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, error);
      assert.deepEqual(w.files(), ["deck.json", "driver.mjs", "pitch.json"]);
    }
  }
});

test("spoken preparation checks the text after pronunciation rules before producing anything", t => {
  const w = workspace(t);
  const rule = { drop: ["^Drop me[.]$"] };
  const voice = { engine: "node driver.mjs" };
  w.file("driver.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("voice-probe","1"); process.exit(1);');
  w.file("story.md", ["# Film", "voice: " + JSON.stringify(voice), "pronounce: " + JSON.stringify(rule),
    "", "## a · slides.number", "values: 1 :: value", "", "Drop me."].join("\n"));
  w.file("deck.json", JSON.stringify({ slides: [{ id: "a", kind: "number", values: [{ value: "1", label: "one" }] }] }));
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "a", page: "slides/a.html", beats: [{ text: "Drop me." }] }] }));
  const files = w.files();
  for (const command of ["plan", "build"]) {
    for (const input of [
      ["story.md"],
      ["--pitch", "pitch.json", "--deck", "deck.json", "--voice-json", JSON.stringify({ ...voice, rules: rule })],
    ]) {
      const result = w.run(command, ...input, "--narration", "spoken");
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /scene.*a.*beat 1.*pronunciation rules leave no speech/);
      assert.deepEqual(w.files(), files);
    }
  }
  const silent = w.run("plan", "story.md", "--narration", "silent", "--voice-json", '{"engine":"stub"}');
  assert.equal(silent.status, 0, silent.stderr);
  assert.equal(JSON.parse(silent.stdout).audio, false);
});

test("the plan and build resolve used pronunciation rules in silent and default modes", t => {
  const w = workspace(t);
  w.file("story.md", ["# Film", "pronounce: missing.json", "", scene.split("\n[en]")[0]].join("\n"));
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "a", page: "slides/a.html", beats: [{ text: "One." }] }] }));
  w.file("deck.json", JSON.stringify({ slides: [{ id: "a", kind: "number", values: [{ value: "1", label: "one" }] }] }));
  const files = w.files();
  for (const command of ["plan", "build"]) {
    for (const mode of [[], ["--narration", "silent"]]) {
      for (const inputs of [
        ["story.md"],
        ["--pitch", "pitch.json", "--deck", "deck.json", "--voice-json", '{"engine":"stub","rules":"missing.json"}'],
      ]) {
        const result = w.run(command, ...inputs, ...mode, "--keys-only");
        assert.equal(result.status, 2, result.stderr);
        assert.match(result.stderr, /no speech rules.*missing\.json/);
        assert.deepEqual(w.files(), files);
      }
    }
  }
});

test("a silent preparation leaves the shared pitch usable for a spoken export", t => {
  const w = workspace(t);
  w.file("page.html", "<p>Example</p>");
  w.file("story.md", ["# Film", 'voice: {"engine":"stub","cps":10}', "", "## quiet · page",
    "page: page.html", "duration: 1", "", "## overview · page", "page: page.html",
    'overlay: {"pointer":[{"at":0.9,"x":0.1,"y":0.1},{"at":"b2","x":0.2,"y":0.1}]}',
    "", "A longer first sentence deliberately separates the two cursor moves.", "", "The second beat."].join("\n"));
  const args = ["build", "story.md", "--narration", "silent", "--only", "quiet", "--keys-only"];
  const quiet = w.run(...args);
  assert.equal(quiet.status, 0, quiet.stderr);
  const pitch = join(w.dir, ".generated-pitch.json");
  const authored = readFileSync(pitch, "utf8");
  const overridden = w.run(...args, "--voice-json", '{"engine":"stub","cps":200}');
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.equal(readFileSync(pitch, "utf8"), authored);
  const spoken = w.run("plan", "--pitch", ".generated-pitch.json", "--narration", "spoken",
    "--only", "overview", "--voice-json", '{"engine":"say","name":"Samantha"}');
  assert.equal(spoken.status, 0, spoken.stderr);
  assert.equal(JSON.parse(spoken.stdout).audio, true);
});

test("spoken build with a loaded voice and no selected beats stops before producing files", t => {
  const w = workspace(t);
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "quiet", beats: [] }] }));
  const files = w.files();
  const result = w.run("build", "--pitch", "pitch.json", "--narration", "spoken", "--engine", "piper");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /selected scenes have no beats to narrate/);
  assert.deepEqual(w.files(), files);
});

test("building keys for a scenario without a voice uses local silence", t => {
  const w = workspace(t);
  w.file("story.md", ["# Summary", "", scene.split("\n[en]")[0]].join("\n"));
  const build = w.run("build", "story.md", "--keys-only");
  assert.equal(build.status, 0, build.stderr);
  const cache = join(w.dir, "cache-home", "cache");
  const receipts = readdirSync(cache).filter(file => file.endsWith(".wav.json"));
  assert.equal(receipts.length, 1);
  assert.equal(JSON.parse(readFileSync(join(cache, receipts[0]!), "utf8")).engine, "stub");
});

test("selected cinematic plan and visual script report the effective caption and speech choices", t => {
  const w = workspace(t);
  const scene = { kind:"proof", material:{source:"sample.html"}, beats:[{text:"Read", speech:"Twenty printed sheets."},{text:"Then read this."}] };
  w.file("film.cinematic.json", JSON.stringify({voice:{engine:"stub",cps:10}, scenes:[
    { ...scene, id:"first",direction:"pitch" }, { ...scene, id:"detail",direction:"technical", captions:{style:"none"} }
  ]}));
  const plan = w.run("plan","--only","detail");
  assert.equal(plan.status,0,plan.stderr);
  assert.equal(JSON.parse(plan.stdout).captions.style,"none");
  const script = w.run("script","--scene","detail","--visual","--voice-json",'{"engine":"stub","cps":5}');
  assert.equal(script.status,0,script.stderr);
  assert.equal(JSON.parse(script.stdout).scenes[0].spans[1].start,scene.beats[0]!.speech!.length / 5);
  assert.deepEqual(w.files(),["film.cinematic.json"]);
  w.file("plan.json", JSON.stringify({captions:{style:"karaoke",srt:true},scenes:[
    { id:"first", beats:[] }, { id:"detail", beats:[], captions:{style:"none"} }
  ]}));
  const reuse = w.run("plan","--pitch","plan.json","--only","detail");
  assert.equal(reuse.status,0,reuse.stderr);
  assert.deepEqual(JSON.parse(reuse.stdout).captions,{style:"none",everywhere:false,srt:true});
});

test("repeated scene names are ambiguous before a selection can write any material", t => {
  const w = workspace(t);
  const id = "answer";
  w.file("story.md","# Repeated\n" + ("## answer · page\npage: file.html\nduration: 2\n").repeat(2));
  w.file("pitch.json", JSON.stringify({scenes:[{id,beats:[]},{id,beats:[]}]}));
  for (const flags of [["--source","story.md"],["--pitch","pitch.json"]]) {
    const build = w.run("build",...flags,"--only",id);
    assert.equal(build.status,2,build.stderr);
    assert.match(build.stderr,/duplicate scene id answer/iu);
  }
  assert.deepEqual(w.files(),["pitch.json","story.md"]);
});

test("a later preview cannot overwrite the recorder or a generated full plan", async t => {
  const {generateFrom} = await import("../../generate.js");
  const w = workspace(t);
  const story = join(w.dir,"film.cinematic.json");
  const scene = { kind:"proof", material:{source:"sample.html"}, beats:[], duration:2 };
  w.file("film.cinematic.json", JSON.stringify({sound:false, scenes:[{...scene,id:"a"}, {...scene,id:"b"}]}));
  const complete = generateFrom(story);
  const before = readFileSync(complete.pitchFile,"utf8");
  const subset = generateFrom(story,{onlyScene:"a"});
  assert.equal(JSON.parse(readFileSync(subset.pitchFile,"utf8")).scenes.length,1);
  assert.equal(readFileSync(complete.pitchFile,"utf8"),before);
  assert.equal(readFileSync(join(w.dir,".generated-cinematic-pitch.json"),"utf8"),before);
});
