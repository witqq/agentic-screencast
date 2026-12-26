import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { clipToFrame } from "../../fit.js";
import { selectBuildScenes } from "../../build-options.js";
import { deviceScene } from "../../device.js";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

function sampleTake(dir:string,size="160x160") {
  execFileSync(createRequire(import.meta.url)("ffmpeg-static"),["-v","error","-nostdin","-y","-f","lavfi","-i","color=size="+size+":d=0.1",join(dir,"take.mp4")]);
}
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../../tests/probe.js", import.meta.url));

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
  const localized = w.run("build","--check", "story.md", "--lang", "en", "--format", "vertical", "--only", "overview", "--narration", "spoken");
  assert.equal(localized.status, 0, localized.stderr);
  const plan = JSON.parse(localized.stdout);
  assert.equal(plan.lang, "en");
  assert.equal(plan.requiresPaidFlag,true);
  assert.ok(!localized.stdout.includes("One result."), "a plan must not echo the narration");
  assert.equal(plan.format, "vertical");
  assert.deepEqual(plan.voice, { engine: "speechkit", name: "john", lang: "ru-RU", speed: "1", execution: "network" });
  assert.deepEqual(plan.scenes, [{ id: "overview", provider: "slides", kind: "number", beats: 1 }]);
  const overridden = w.run("build","--check", "story.md", "--lang", "en", "--narration", "silent",
    "--voice-json", '{"engine":"stub","name":"explicit"}');
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.equal(JSON.parse(overridden.stdout).requiresPaidFlag,false);
  assert.deepEqual(JSON.parse(overridden.stdout).voice, { engine: "stub", name: "explicit", execution: "local" });
  assert.deepEqual(w.files(), ["story.md"]);
});

test("the spoken plan distinguishes effective voice settings and stops with unresolved audio", t => {
  const w = workspace(t);
  w.file("story.md", ["# Film", "", "## overview · slides.number", "values: 1 :: result", "", "One result."].join("\n"));
  const options = ["story.md", "--narration", "spoken", "--voice-json"];
  const english = w.run("build","--check", ...options, '{"engine":"speechkit","name":"john","lang":"en-US","speed":0.65,"pitch":2}');
  assert.equal(english.status, 0, english.stderr);
  assert.deepEqual(JSON.parse(english.stdout).voice,
    { engine: "speechkit", name: "john", lang: "en-US", speed: "0.65", pitch: 2, execution: "network" });
  const system = w.run("build","--check", ...options, '{"engine":"say"}');
  assert.equal(system.status, 0, system.stderr);
  assert.deepEqual(JSON.parse(system.stdout).voice, { engine: "say", name: "Milena", execution: "local" });
  for (const command of [["build","--check"], ["build"]]) {
    for (const voice of [{ engine: "speechkit" }, { engine: "speechkit", name: 42 }, { engine: "recorded" }]) {
      const result = w.run(...command, ...options, JSON.stringify(voice));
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
  const result = w.run("build","--check", "story.md");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /read-only plan cannot inspect external scene provider custom/);
  assert.deepEqual(w.files(), ["provider.mjs", "story.md"]);
});

test("incompatible narration stops slides, builds and keys-only before files or provider calls", t => {
  const w = workspace(t);
  w.file("provider.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("provider-ran","1"); process.exit(1);');
  w.file("story.md", [
    "# Summary", 'voice: {"engine":"node provider.mjs"}',
    'providers: {"custom":"node provider.mjs"}', "",
    "## overview · custom", "", "One result.",
  ].join("\n"));
  const files = w.files();

  for (const [args, message] of [
    [["slides","story.md","--json","--narration","silent"], /silent export needs the stub voice/],
    [["build", "story.md", "--narration", "silent"], /silent export needs the stub voice/],
    [["build", "story.md", "--keys-only", "--narration", "silent"], /silent export needs the stub voice/],
    [["build", "story.md", "--voice-json", '{"engine":"stub"}', "--narration", "spoken"], /spoken export needs a real voice/],
    [["build", "story.md", "--narration"], /--narration expects a value/],
    [["build", "story.md", "--narration", "silent", "--voice-json", '{"engine":"stub"}', "--keys-only", "--only", "absent"],
      /no scene.*absent/i],
    [["build", "story.md", "--keys-only", "--only"], /--only expects a value/],
    [["build", "story.md", "--format", "invalid", "--keys-only"], /format: unknown.*invalid/i],
  ] as const) {
    const result = w.run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(w.files(), files);
  }
});

test("plans distinguish an export from a cache operation and include the actual frame", t => {
  const w = workspace(t);
  w.file("story.md", ["# Film", "lang: en", 'frame: {"width":540,"height":960}', "",
    "## overview · page", "page: view.html", "duration: 1", "", "## details · page", "page: detail.html", "duration: 2"].join("\n"));
  const render = w.run("build","--check", "--source", "story.md", "--only", "details", "--code-style", "--out", "selected.mp4");
  assert.equal(render.status, 0, render.stderr);
  assert.deepEqual(JSON.parse(render.stdout), {
    action: "export", status:"preview", requiresPaidFlag:false, out: join(w.dir, "selected.mp4"), codeStyle: true, source: join(w.dir, "story.md"),
    lang: "en", width: 540, height: 960, format: "vertical", narration: null, audio: true,
    voice: {engine:"stub",name:"nullvoice",execution:"local"}, captions: {style:"bar",everywhere:false,srt:false},
    scenes: [{id:"details",provider:"page",kind:"page",beats:0}],
  });
  const keys = w.run("build","--check", "story.md", "--keys-only", "--out", "selected.mp4");
  assert.equal(keys.status, 0, keys.stderr);
  assert.equal(JSON.parse(keys.stdout).action, "keys-only");
  assert.equal(JSON.parse(keys.stdout).out, null);
  assert.deepEqual(w.files(), ["story.md"]);
});

test("silent plans explicitly disable the exported audio even with authored music", t => {
  const w = workspace(t);
  w.file("music.wav", "existence only: planning must not decode this");
  const source = ["# Film", 'music: {"file":"music.wav","bpm":120}', "", scene.split("\n[en]")[0]].join("\n");
  w.file("story.md", source);
  const files = w.files();
  for (const story of [source, source.replace("values: 1 :: value", "values: 1 :: value\nmusic: stop")]) {
    w.file("story.md", story);
    const result = w.run("build","--check", "story.md", "--narration", "silent");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).audio, false);
    assert.deepEqual(w.files(), files);
  }
});

test("unsupported build inputs fail before using a default scenario or running its voice", t => {
  const w = workspace(t);
  w.file("driver.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("voice-probe","1"); process.exit(1);');
  w.file("story.md", ["# Film", 'voice: {"engine":"node driver.mjs"}', "", scene.split("\n[en]")[0]].join("\n"));
  w.file("pitch.json", JSON.stringify({ scenes: [{ id: "old", beats: [] }] }));
  w.file("deck.json", JSON.stringify({ slides: [] }));
  const files = w.files();
  for (const params of [
    ["build", "--deck", "deck.json"], ["build","--check", "--pitch", "pitch.json"], ["slides", "--deck", "deck.json"],
    ["check", "--pitch", "pitch.json"], ["order", "--pitch", "pitch.json"],
    ["build", "--engine", "stub"], ["build","--check", "--voice", "silent"], ["build", "--pitch=pitch.json", "--keys-only"],
  ] as const) {
    const flag = params[1] === "--check" ? params[2] : params[1];
    const result = w.run(...params);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes(flag.split("=")[0]!));
    assert.match(result.stderr, flag === "--engine" || flag === "--voice" ? /--voice-json/ : /--source/);
    assert.deepEqual(w.files(), files);
  }
  const voices = w.run("voices", "--engine", "stub");
  assert.equal(voices.status, 0, voices.stderr);
  assert.deepEqual(JSON.parse(voices.stdout), ["nullvoice"]);
});

test("internal scene selection rejects unusable plans before speech preparation", () => {
  const first = { id: "a", page: "slides/a.html", beats: [{ text: "One." }] };
  assert.throws(() => selectBuildScenes([]), /film needs at least one scene/);
  assert.throws(() => selectBuildScenes([first, first], "a"), /duplicate scene id a/);
  for (const [invalid, error] of [
    [{ id: "b" }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [null] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "Two.", speech: 42 }] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "Two.", speech: " " }] }, /scene.*b.*needs a beats array/],
    [{ id: "b", beats: [{ text: "" }] }, /scene.*b.*needs a beats array/],
    [null, /scene 2 needs an id/],
  ] as const) {
    assert.throws(() => selectBuildScenes([first, invalid as never]), error);
  }
});

test("spoken preparation checks the text after pronunciation rules before producing anything", t => {
  const w = workspace(t);
  const rule = { drop: ["^Drop me[.]$"] };
  const voice = { engine: "node driver.mjs" };
  w.file("driver.mjs", 'import {writeFileSync} from "node:fs"; writeFileSync("voice-probe","1"); process.exit(1);');
  w.file("story.md", ["# Film", "voice: " + JSON.stringify(voice), "pronounce: " + JSON.stringify(rule),
    "", "## a · slides.number", "values: 1 :: value", "", "Drop me."].join("\n"));
  w.file("other.md", ["# Film", "", "## a · slides.number", "values: 1 :: value", "", "Drop me."].join("\n"));
  const files = w.files();
  for (const command of [["build","--check"], ["build"]]) {
    for (const input of [
      ["story.md"],
      ["other.md", "--voice-json", JSON.stringify({ ...voice, rules: rule })],
    ]) {
      const result = w.run(...command, ...input, "--narration", "spoken");
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /scene.*a.*beat 1.*pronunciation rules leave no speech/);
      assert.deepEqual(w.files(), files);
    }
  }
  const silent = w.run("build","--check", "story.md", "--narration", "silent", "--voice-json", '{"engine":"stub"}');
  assert.equal(silent.status, 0, silent.stderr);
  assert.equal(JSON.parse(silent.stdout).audio, false);
});

test("the plan and build resolve used pronunciation rules in silent and default modes", t => {
  const w = workspace(t);
  w.file("story.md", ["# Film", "pronounce: missing.json", "", scene.split("\n[en]")[0]].join("\n"));
  w.file("other.md", ["# Film", "", scene.split("\n[en]")[0]].join("\n"));
  const files = w.files();
  for (const command of [["build","--check"], ["build"]]) {
    for (const mode of [[], ["--narration", "silent"]]) {
      for (const inputs of [
        ["story.md"],
        ["other.md", "--voice-json", '{"engine":"stub","rules":"missing.json"}'],
      ]) {
        const result = w.run(...command, ...inputs, ...mode, "--keys-only");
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
  const plans = () => w.files().filter(file => file.startsWith(".generated-"));
  const files = plans();
  assert.equal(files.length, 1);
  assert.match(files[0]!, /^\.generated-pitch-[a-f0-9]{64}\.json$/);
  const pitch = join(w.dir, files[0]!);
  const authored = readFileSync(pitch, "utf8");
  const overridden = w.run(...args, "--voice-json", '{"engine":"stub","cps":200}');
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.deepEqual(plans(), files);
  assert.equal(readFileSync(pitch, "utf8"), authored);
  const spoken = w.run("build","--check", "story.md", "--narration", "spoken",
    "--only", "overview", "--voice-json", '{"engine":"say","name":"Samantha"}');
  assert.equal(spoken.status, 0, spoken.stderr);
  assert.equal(JSON.parse(spoken.stdout).audio, true);
});

test("spoken build with a loaded voice and no selected beats stops before producing files", t => {
  const w = workspace(t);
  w.file("story.md", "# Film\n\n## quiet · page\npage: view.html\nduration: 2\n");
  const files = w.files();
  const result = w.run("build", "story.md", "--narration", "spoken", "--voice-json", '{"engine":"piper"}');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /selected scenes have no beats to narrate/);
  assert.deepEqual(w.files(), files);
});

test("building keys for a scenario without a voice uses local silence", t => {
  const w = workspace(t);
  w.file("story.md", ["# Summary", "", scene.split("\n[en]")[0]].join("\n"));
  const build = w.run("build", "story.md", "--keys-only");
  assert.equal(build.status, 0, build.stderr);
  assert.equal(JSON.parse(build.stdout).keys[0].id, "overview");
  assert.match(readFileSync(join(w.dir, "slides/overview.html"), "utf8"), />value</);
  const cache = join(w.dir, "cache-home", "cache");
  const receipts = readdirSync(cache).filter(file => file.endsWith(".wav.json"));
  assert.equal(receipts.length, 1);
  assert.equal(JSON.parse(readFileSync(join(cache, receipts[0]!), "utf8")).engine, "stub");
});

test("selected cinematic plan and visual script report the effective caption and speech choices", t => {
  const w = workspace(t);
  const scene = { kind:"proof", material:{source:"sample.html"}, beats:[{text:"Read", speech:"Twenty printed sheets."},{text:"Then read this."}] };
  w.file("story.md", filmMarkdown({voice:{engine:"stub",cps:10}, captions:{style:"karaoke",srt:true}, scenes:[
    { ...scene, id:"first",direction:"pitch" }, { ...scene, id:"detail",direction:"technical", captions:{style:"none"} }
  ]}));
  const plan = w.run("build","--check","--only","detail");
  assert.equal(plan.status,0,plan.stderr);
  assert.deepEqual(JSON.parse(plan.stdout).captions,{style:"none",everywhere:true,srt:true});
  const script = w.run("script","--scene","detail","--visual","--voice-json",'{"engine":"stub","cps":5}');
  assert.equal(script.status,0,script.stderr);
  assert.equal(JSON.parse(script.stdout).scenes[0].spans[1].start,scene.beats[0]!.speech!.length / 5);
  assert.deepEqual(w.files(),["story.md"]);
});

test("repeated scene names are ambiguous before a selection can write any material", t => {
  const w = workspace(t);
  const id = "answer";
  w.file("story.md","# Repeated\n" + ("## answer · page\npage: file.html\nduration: 2\n").repeat(2));
  const build = w.run("build","--source","story.md","--only",id);
  assert.equal(build.status,2,build.stderr);
  assert.match(build.stderr,/duplicate scene id answer/iu);
  assert.deepEqual(w.files(),["story.md"]);
});

test("a later preview cannot overwrite the recorder or a generated full plan", async t => {
  const {generateFrom} = await import("../../generate.js");
  const w = workspace(t);
  const story = join(w.dir,"film.md");
  const scene = { kind:"proof", material:{source:"sample.html"}, beats:[], duration:2 };
  w.file("film.md", filmMarkdown({sound:false, scenes:[{...scene,id:"a"}, {...scene,id:"b"}]}));
  const complete = generateFrom(story);
  const before = readFileSync(complete.pitchFile,"utf8");
  const subset = generateFrom(story,{onlyScene:"a"});
  assert.equal(JSON.parse(readFileSync(subset.pitchFile,"utf8")).scenes.length,1);
  assert.equal(readFileSync(complete.pitchFile,"utf8"),before);
  assert.deepEqual(w.files().filter(file => file.startsWith(".generated-")).map(file => join(w.dir,file)),
    [complete.pitchFile, subset.pitchFile].sort());
});

test("slides --json describes generated and authored materials without synthesizing or assuming a take sidecar", t => {
  const w = workspace(t);
  w.file("story.md", [
    "# Trip", "lang: en", 'voice: {"engine":"stub"}', "",
    "## open · slides.number", "values: 3 :: stops", "", "Three stops.", "",
    "## map · page", "page: map.html", "target: body", "", "@moment arrive", "@hold sign :: return value", "Read the sign.", "",
    "## ride · video", "file: ride.mp4", "", "We arrived.",
  ].join("\n"));
  w.file("map.html", '<code data-scene-target="sign">return value</code>');
  w.file("ride.mp4", "metadata only");
  const read = () => {
    const p = w.run("slides","--source","story.md","--json");
    assert.equal(p.status, 0, p.stderr);
    return JSON.parse(p.stdout);
  };
  const manifest=read();
  assert.equal(manifest.contract,"prepared-scenes/1");
  const [intro,map,take]=manifest.scenes;
  assert.equal(intro.artifacts[0].digest,intro.material.digest);
  assert.equal(map.material.path,"map.html");
  assert.equal(map.beats[0].moment,"arrive");
  assert.equal(map.beats[0].focus.expression,"return value");
  assert.equal(take.evidence.expressions,"unsupported");
  assert.ok(manifest.inputs.some((f:{path:string;digest:string|null})=>f.path===take.take.path && f.digest===null));
  assert.deepEqual(read(),manifest);
  w.file("ride.mp4.marks.json",JSON.stringify({marks:{enter:1},clicks:[]}));
  const updated=read();
  assert.equal(updated.scenes[2].take.marks.enter,1);
  assert.notDeepEqual(updated.inputs,manifest.inputs);
  assert.equal(w.files().includes("cache-home"),false);
});

test("cinematic preparation keeps authored targets separate from expression evidence", t => {
  const w = workspace(t);
  w.file("map.html","<main>Find the exit</main>");
  w.file("film.md",filmMarkdown({scenes:[{id:"find",kind:"mechanism",material:{source:"map.html"},
    beats:[{text:"Exit",target:"sign",motion:"still"}]}]}));
  const result=w.run("slides","--source","film.md","--json");
  assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(result.stdout);
  assert.equal(manifest.format,"cinematic");
  assert.equal(manifest.scenes[0].material.path,"map.html");
  assert.deepEqual(manifest.scenes[0].targets.declared,["sign"]);
  assert.equal(manifest.scenes[0].evidence.expressions,"unsupported");
});

test("the prepared beat distinguishes the clock mark from its visual target", t => {
  const w = workspace(t);
  sampleTake(w.dir);
  w.file("take.mp4.marks.json",JSON.stringify({
    marks:{open:1,saved:4,badge:2}, clicks:[],trimmed:0,
    size:{width:1000,height:1000}, rects:{badge:[.2,.3,.1,.2]},
  }));
  w.file("film.md",filmMarkdown({
    frame:{width:160,height:100,fps:25},direction:"warm-terminal",
    scenes:[{id:"demo",kind:"proof",material:{source:"take.mp4"},
      beats:[{text:"Working",mark:"@open",target:"badge"},{text:"Success",moment:"done",mark:"@saved",motion:"highlight"}]}]
  }));
  const r=w.run("slides","--source","film.md","--json");
  assert.equal(r.status,0,r.stderr);
  const scene=JSON.parse(r.stdout).scenes[0];
  assert.equal(scene.take.marks.saved,4);
  assert.equal(scene.beats[1].clipAt,4);
  assert.equal(scene.beats[1].mark,"@saved");
  assert.equal(scene.beats[1].target,"badge");
  assert.equal(scene.beats[1].moment,"done");
  assert.equal(scene.targets.areas.badge.area.length,4);
  sampleTake(w.dir,"160x192");
  const files=w.files();
  assert.equal(w.run("build","--check","film.md").status,0);
  for(const command of ["slides","animatic"]){
    const checked=w.run(command,"--source","film.md",...(command==="slides"?["--json"]:["--narration","silent"]));
    assert.notEqual(checked.status,0);
    assert.match(checked.stderr,/aspect ratios differ/);
    assert.deepEqual(w.files(),files);
  }
});
test("slides rejects spoken pages without a beat before writing",t=>{
 const w=workspace(t);
 w.file("story.md",['# Trip','voice: {"engine":"piper"}','','## quiet · page','page: page.html','duration: 3',''].join("\n"));
 w.file("page.html","<main>Silent</main>");
 const before=w.files();
 const result=w.run("slides","story.md","--json","--narration","spoken");
 assert.equal(result.status,2,result.stderr);
 assert.match(result.stderr,/no beats to narrate/);
 assert.deepEqual(w.files(),before);
});

test("a silent freeze retains its source seconds and chosen mark",t=>{
 const w=workspace(t);
 w.file("take.mp4","material");
 w.file("film.md",filmMarkdown({
  scenes:[{id:"stop",kind:"proof",duration:3,freezeAt:"@stop",material:{source:"take.mp4",marks:{open:1,stop:4}},beats:[]}]
 }));
 const r=w.run("slides","--source","film.md","--json");
 assert.equal(r.status,0,r.stderr);
 const scene=JSON.parse(r.stdout).scenes[0];
 assert.equal(scene.freezeAt,4);
 assert.equal(scene.freezeMark,"@stop");
});

test("Markdown retains raw take marks, edit bounds and the freeze coordinate space",t=>{
 const w=workspace(t);
 w.file("take.mp4","material");
 w.file("take.mp4.marks.json",JSON.stringify({marks:{open:1,stop:4},clicks:[],trimmed:0}));
 for (const retimed of [false,true]) {
   w.file("story.md",["# Trip","","## take · video","file: take.mp4","from: @open","to: 7",
    "freezeAt: @stop+0.25",...(retimed?['speed: [{"from":0,"to":1,"rate":0.5}]']:[]),"","Observe the stop."].join("\n"));
   const result=w.run("slides","story.md","--json");
   assert.equal(result.status,0,result.stderr);
   const scene=JSON.parse(result.stdout).scenes[0];
   assert.deepEqual(scene.take.trim,{from:1,to:7});
   assert.equal(scene.take.marks.stop,4);
   assert.equal(scene.take.authored.from,"@open");
   assert.equal(scene.freezeMark,"@stop+0.25");
   assert.equal(scene.freezeAt,retimed ? 4.25 : 3.25);
   assert.equal(scene.freezeTimeBase,retimed?"retimed-clip":"trimmed-clip");
 }
});

test("prepared targets preserve role, selector and post-fit geometry",t=>{
 const w=workspace(t);
 sampleTake(w.dir);
 w.file("take.mp4.marks.json",JSON.stringify({marks:{box:.5},clicks:[],trimmed:0,
   size:{width:1000,height:1000},rects:{box:[.25,.25,.5,.5]}}));
 w.file("map.html","<main>Station</main>");
 w.file("story.md",["# Trip","lang: en","","## visit · video","file: take.mp4","fit: cover 0.5 0.5","duration: 4",
   'overlay: {"marks":[{"at":0.5,"kind":"circle","area":"@box","draw":0.6}]}',
   'spotlight: [{"area":"@box","at":1}]',"","A square.","",
   "## next · page","page: map.html","target: body","focus: main @ b1","mustRead: main","","A station."].join("\n"));
 const r=w.run("slides","story.md","--json");
 assert.equal(r.status,0,r.stderr);
 const [take,map]=JSON.parse(r.stdout).scenes;
 assert.deepEqual(take.targets.declared,["box"]);
 assert.deepEqual(take.targets.bindings.filter((b:{name:string})=>b.name==="box").map((b:{role:string;area:number[]})=>[b.role,b.area]),
   [["overlay.marks[0]",[.25,.0556,.5,.8889]],["spotlight[0]",[.25,.0556,.5,.8889]]]);
 assert.deepEqual(map.targets.focus,[{sel:"main",at:"b1"}]);
 assert.equal(map.targets.mustRead,"main");
});

test("device scenes distinguish camera space and frame marks, preserving action selectors",t=>{
 const w=workspace(t);
 w.file("take.mp4","material");
 w.file("map.html","<main>Station</main>");
 w.file("story.md",["# Trip","lang: en","","## visit · video","file: take.mp4","device: frame","duration: 4",
   'overlay: {"camera":[{"at":0.5,"area":[0.2,0.2,0.1,0.1],"hold":1}],"marks":[{"at":0.5,"kind":"circle","area":[0.1,0.1,0.3,0.3]}],"stickers":[{"at":1,"text":"Here","point":[0.1,0.1]}]}',
   "","A square.","","## map · page","page: map.html","target: body",
   'overlay: {"pointer":[{"at":0,"x":0.2,"y":0.2,"magnet":"#sw"},{"at":1,"x":0.1,"y":0.1,"drag":"#card"},{"at":2,"x":0.4,"y":0.5}],"actions":[{"at":1,"kind":"toggle","target":"#sw","glide":".row"}]}',
   "","A station."].join("\n"));
 const r=w.run("slides","story.md","--json");
 assert.equal(r.status,0,r.stderr);
 const [take,map]=JSON.parse(r.stdout).scenes;
 const bindings=(scene:typeof take)=>Object.fromEntries(scene.targets.bindings.map((b:{role:string;space?:string;target?:string})=>[b.role,b.space??b.target]));
 assert.deepEqual(bindings(take),{"overlay.camera[0]":"clip","overlay.marks[0]":"frame","overlay.stickers[0]":"frame"});
 assert.deepEqual(bindings(map),{"overlay.pointer[0].magnet":"#sw","overlay.pointer[1].drag":"#card","overlay.actions[0]":"#sw","overlay.actions[0].glide":".row"});
});

test("preparation tracks embedded images and treats every valid scene ID as data",t=>{
 const w=workspace(t);
 w.file("story.md",["# Trip","lang: en","","## __proto__ · slides.number","values: 2 :: stops","","Two stops.",
   "","## next · page","page: map.html","target: body",
   'overlay: {"stickers":[{"at":1,"image":"badge.svg","point":[0.1,0.1]}]}',
   "","A station."].join("\n"));
 w.file("map.html","<main>Station</main>");
 const prepare=(color:string)=>{
   w.file("badge.svg",'<svg xmlns="http://www.w3.org/2000/svg"><circle r="4" fill="'+color+'"/></svg>');
   const r=w.run("slides","story.md","--json");
   assert.equal(r.status,0,r.stderr);
   return JSON.parse(r.stdout);
 };
 const a=prepare("red"),b=prepare("blue");
 assert.equal(a.scenes[0].id,"__proto__");
 assert.equal(a.scenes[0].material.generated,true);
 assert.equal(a.scenes[0].artifacts[0].path,a.scenes[0].material.path);
 const badge=(m:typeof a)=>m.inputs.find((x:{path:string})=>x.path==="badge.svg").digest;
 assert.notEqual(badge(a),badge(b));
});

test("custom emoji lookup records absence, selection and replacement of embedded SVGs",t=>{
 const w=workspace(t);
 w.file("story.md",["# Launch",'emoji: {"dir":"icons"}',"","## first · page","page: page.html","duration: 4",
   'overlay: {"stickers":[{"at":1,"emoji":"🚀","point":[0.5,0.5]}]}',"","Launch."].join("\n"));
 w.file("page.html","<main>Ready</main>");
 mkdirSync(join(w.dir,"icons"));
 const path="icons/emoji_u1f680.svg";
 const read=()=>{
   const r=w.run("slides","story.md","--json");
   assert.equal(r.status,0,r.stderr);
   return JSON.parse(r.stdout).inputs.find((x:{path:string})=>x.path===path).digest;
 };
 assert.equal(read(),null);
 w.file(path,'<svg fill="red"/>');
 const red=read();
 assert.match(red,/^[a-f0-9]{64}$/);
 w.file("icons/emoji_u1f600.svg","<svg/>");
 assert.equal(read(),red);
 w.file(path,'<svg fill="blue"/>');
 assert.notEqual(read(),red);
});

test("public scenes match the closed schema without exposing take bookkeeping",t=>{
 const w=workspace(t);
 w.file("ride.mp4","material");
 const schema=JSON.parse(w.run("schema").stdout);
 assert.equal(schema.additionalProperties,false);
 for(const marked of [false,true]){
   if(marked)w.file("ride.mp4.marks.json",JSON.stringify({marks:{stop:1},clicks:[],trimmed:0}));
   w.file("story.md",["# Ride","lang: en","","## ride · video","file: ride.mp4",
     ...(marked?["stills: @stop :: arrival"]:[]),"","The final station."].join("\n"));
   const result=w.run("scenes","story.md");
   assert.equal(result.status,0,result.stderr);
   const [scene]=JSON.parse(result.stdout);
   assert.deepEqual(Object.keys(scene).sort(),schema.required.sort());
   assert.ok(Object.keys(scene).every(name=>Object.hasOwn(schema.properties,name)));
   assert.equal(result.stdout.includes(w.dir),false);
 }
});

test("prepared material and embedded asset paths share the source directory", t=>{
 const w=workspace(t);
 w.file("story.md",["# Map","lang: en","","## here · page","page: "+join(w.dir,"map.html"),"target: body",
   "overlay: "+JSON.stringify({stickers:[{image:join(w.dir,"badge.svg"),at:1,point:[.5,.5]}]}),"","Here."].join("\n"));
 w.file("map.html","<main>Here</main>");
 w.file("badge.svg","<svg/>");
 const r=w.run("slides","story.md","--json");
 assert.equal(r.status,0,r.stderr);
 const manifest=JSON.parse(r.stdout);
 assert.equal(manifest.scenes[0].material.path,"map.html");
 assert.deepEqual(manifest.inputs.map((f:{path:string})=>f.path).sort(),["badge.svg","map.html"]);
});

test("recorded device anchors follow the camera exactly once, explicit frame coordinates stay fixed",t=>{
  const w=workspace(t);
  const area:[number,number,number,number]=[.1,.2,.1,.1];
  sampleTake(w.dir);
  w.file("take.mp4.marks.json",JSON.stringify({marks:{box:.5},clicks:[],trimmed:0,
    size:{width:1000,height:1000},rects:{box:area}}));
  for (const kind of ["frame","phone","browser"] as const) {
    w.file("story.md",["# Trip","lang: en","","## visit · video","file: take.mp4","device: "+kind,"duration: 4",
      'overlay: {"camera":[{"at":0.1,"area":"@box","hold":1}],"marks":[{"at":0.5,"kind":"circle","area":"@box"},{"at":1,"kind":"circle","area":[0.1,0.2,0.1,0.1]}]}',
      "","A square."].join("\n"));
    for (const portrait of [false,true]) {
      const r=w.run("slides","story.md","--json",...(portrait?["--format","vertical"]:[]));
      assert.equal(r.status,0,r.stderr);
      const b=JSON.parse(r.stdout).scenes[0].targets.bindings;
      const [width,height]=portrait?[1080,1920]:[1920,1080];
      const camera=deviceScene({kind},1,width,height,{camera:[{area:b[0].area}]}).overlay!.camera[0]!.area;
      assert.deepEqual(b[0].area,area);
      assert.deepEqual(b[1].area,camera);
      assert.deepEqual(b[2].area,area);
      if(kind==="frame"&&!portrait) {
        assert.ok(Math.abs(b[1].area[0]*width-657.6)<.01);
        assert.ok(Math.abs(b[1].area[1]*height-313.2)<.01);
      }
    }
  }
  sampleTake(w.dir,"160x192");
  const mismatch=w.run("slides","story.md","--json");
  assert.notEqual(mismatch.status,0);
  assert.match(mismatch.stderr,/aspect ratios differ/);
});

test("both scenario formats reject a fully cropped target while preserving partial boxes and cursor points",t=>{
  const w=workspace(t);
  w.file("take.mp4","material");
  w.file("take.mp4.marks.json",JSON.stringify({marks:{box:.5},clicks:[],trimmed:0,
    size:{width:1000,height:1000},rects:{box:[.1,.01,.1,.05]}}));
  w.file("story.md",["# Trip","lang: en","","## visit · video","file: take.mp4","fit: cover","duration: 4",
    'overlay: {"marks":[{"at":0.5,"kind":"circle","area":"@box"}]}',"","A square."].join("\n"));
  w.file("film.md",filmMarkdown({scenes:[{id:"visit",kind:"proof",material:{source:"take.mp4"},
    beats:[{text:"Badge",target:"box",motion:"highlight"}]}]}));
  for(const name of ["story.md","film.md"]){
    const r=w.run("slides",name,"--json");
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/box.*outside frame/);
  }
  w.file("take.mp4.marks.json",JSON.stringify({marks:{box:.5},clicks:[],trimmed:0,rects:{box:[.1,.2,.1,.1]}}));
  for (const name of ["story.md","film.md"]) {
    const r=w.run("slides",name,"--json");
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/box.*recorded size required/);
  }
  const clip={width:1000,height:1000},frame={width:1920,height:1080},fit={mode:"cover" as const,x:.5,y:.5};
  assert.deepEqual(clipToFrame([.1,.2,.1,.1],clip,frame,fit),[.1,0,.1,.1444]);
  assert.equal(clipToFrame([2,.2,.1,.1],clip,frame,undefined)[2],0);
  assert.equal(clipToFrame([-.2,.2,.1,.1],clip,frame,undefined)[2],0);
  assert.deepEqual(clipToFrame([-.1,.2,.2,.1],clip,frame,undefined),[.2188,.2,.0563,.1]);
  assert.deepEqual(clipToFrame([.5,.5,0,0],clip,frame,fit),[.5,.5,0,0]);
});
