import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseSource } from "../../source.js";

test("a title alone starts a film without selecting a genre or copying sample content", t => {
  const cwd = mkdtempSync(join(tmpdir(),"sc-neutral-"));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
  for (const directed of [false,true]) {
    const out = directed ? "directed.md" : "plain.md";
    const result = spawnSync(process.execPath,[cli,"new","--title","Open door","--no-defaults",
      "--out",out,...(directed ? ["--cinematic"] : [])],{cwd,encoding:"utf8"});
    assert.equal(result.status,0,result.stderr);
    const film = parseSource(join(cwd,out));
    assert.equal(film.title,"Open door");
    assert.equal(film.voice?.engine,"stub");
    assert.equal(film.cinematicFilm?.genre,undefined);
    assert.equal(film.scenes.length,1);
    assert.equal(film.scenes[0].provider,directed ? "page" : "slides");
  }
});

test("new resolves personal choices once, across ordinary and directed starters", t => {
  const cwd = mkdtempSync(join(tmpdir(), "starter-defaults-"));
  t.after(() => rmSync(cwd, { recursive:true, force:true }));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const run = (...args:string[]) => spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding:"utf8", env:{ PATH:process.env.PATH, HOME:cwd, USERPROFILE:cwd },
  });
  const config = join(cwd,".config","agentic-screencast");
  mkdirSync(config,{recursive:true});
  const file = join(config,"defaults.json");
  const voice = {engine:"openai", model:"gpt-live-1.1", name:"willow", instructions:"Speak conversationally."};
  writeFileSync(file,JSON.stringify({voice, lang:"ru", format:"vertical", zone:"plain",
    captions:{style:"none", everywhere:false, srt:false}}));
  for (const [i,flags] of [[],["--cinematic"],["--title","Встреча"],["--title","Встреча","--cinematic"]].entries()) {
    const out = i ? i + "/story.md" : "story.md";
    const result = run("new","reel",...flags,...(i ? ["--out",out] : []));
    assert.equal(result.status,0,result.stderr);
    const parsed = parseSource(join(cwd,out));
    assert.deepEqual(parsed.voice,voice);
    assert.equal(parsed.lang,"ru");
    assert.deepEqual(parsed.safe,{top:96,bottom:128,left:65,right:65});
    assert.equal(parsed.captions?.style,"none");
    assert.equal(parsed.captions?.srt,false);
  }
  const original = readFileSync(join(cwd,"story.md"),"utf8");
  assert.equal(run("new","pitch").status,2);
  assert.equal(readFileSync(join(cwd,"story.md"),"utf8"),original);
  const preview = JSON.parse(run("build","--check").stdout);
  assert.equal(preview.voice.model,voice.model);
  assert.equal(preview.voice.name,"willow");
  assert.equal(JSON.parse(run("build","--check","--voice-json",'{"engine":"openai","name":"willow"}').stdout).voice.model,"gpt-live-1.2");
  assert.equal(preview.requiresPaidFlag,true);
  assert.equal(preview.width,1080);
  assert.equal(preview.height,1920);
  assert.match(run("build","--keys-only").stderr,/--allow-paid/);
  const override = run("new","pitch","--format","square","--zone","platform","--lang","en",
    "--voice-json",'{"engine":"stub"}',"--captions-json",'{"style":"subtitle"}',"--out","override.md");
  assert.equal(override.status,0,override.stderr);
  const film = parseSource(join(cwd,"override.md"));
  assert.deepEqual([film.lang,film.format,film.zone,film.voice?.engine,film.captions?.style],
    ["en","square","platform","stub","subtitle"]);
  writeFileSync(file,"{invalid");
  assert.equal(run("new","pitch","--out","invalid.md").status,2);
  assert.equal(run("new","pitch","--no-defaults","--out","plain.md").status,0);
  assert.equal(JSON.parse(run("build","--check","plain.md").stdout).voice.engine,"stub");
  assert.deepEqual(JSON.parse(run("build","--check").stdout),preview);
});
