import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { voiceJobs } from "../../voice/request.js";

const cli=fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
const loader=new URL("../realtime-fixture.js",import.meta.url);
const posix={skip:process.platform==="win32"};

function simulation(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),"speech-queue-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=(name:string)=>join(dir,name);
  writeFileSync(file(".env"),"OPENAI_API_KEY=test-personal-openai\n");
  const story=(...lines:string[])=>writeFileSync(file("story.md"),[
    '# Voice','voice: {"engine":"openai","name":"marin","model":"gpt-realtime-2.1-mini"}',"","## clip · slides.hero","title: Order","",lines.join("\n\n"),
  ].join("\n"));
  const run=(width?:string,mode="batch",...args:string[])=>spawnSync(process.execPath,[cli,"build","story.md",
    ...(args.includes("--check")?[]:["--keys-only","--allow-paid"]),...args],{cwd:dir,encoding:"utf8",env:{
      PATH:process.env.PATH,HOME:dir,LANG:"en",TEST_TAKE:mode,AGENTIC_SCREENCAST_VOICE_JOBS:width,
      NODE_OPTIONS:"--experimental-loader="+loader.href}});
  const events=()=>existsSync(file("requests"))?readFileSync(file("requests"),"utf8").trim().split("\n").map(line=>{
    const row=JSON.parse(line);
    return row.finish?"-"+row.finish:row.response?"+"+row.response.input[0].content[0].text:"";
  }).filter(Boolean):[];
  const cache=file(".agentic-screencast/cache");
  const files=(suffix:string)=>readdirSync(cache).filter(f=>f.endsWith(suffix));
  return {run,story,events,files,cache};
}

test("parallelism is opt-in and bounded, duplicate audio is spliced in story order",posix,t=>{
  for(const width of [undefined,"2","4"]){
    const w=simulation(t);
    w.story("A","B","C","D","A");
    const r=w.run(width);
    assert.equal(r.status,0,r.stderr);
    const beats=JSON.parse(r.stdout).keys[0].beats;
    assert.deepEqual(beats.map((b:{spoken:number})=>b.spoken),[.25,.5,.75,1,.25]);
    assert.equal(beats[0].key,beats[4].key);
    const expected=width==="4"?["+A","+B","+C","+D","-D","-C","-B","-A"]:
      width==="2"?["+A","+B","-B","-A","+C","+D","-D","-C"]:["+A","-A","+B","-B","+C","-C","+D","-D"];
    assert.deepEqual(w.events(),expected);
    const mix=readFileSync(join(w.cache,w.files(".wav").find(f=>f.startsWith("join-"))!));
    const offset=mix.indexOf("data")+8;
    assert.deepEqual([.1,.35,.85,1.6,2.6].map(time=>mix.readInt16LE(offset+Math.round(time*48000)*2)),
      [257,514,771,1028,257]);
  }
});

test("a lost attempt drains its peers and a retry cannot spend on any other phrase",posix,t=>{
  const w=simulation(t);
  w.story("A","B","C","D");
  const lost=w.run("2","batch-failure");
  assert.notEqual(lost.status,0);
  const token=lost.stderr.match(/--retry ([\w-]+)/)?.[1];
  assert.ok(token,lost.stderr);
  assert.deepEqual(w.events(),["+A","+B","-B","-A"]);
  assert.equal(w.files(".wav").length,1);
  assert.equal(w.files(".pending").length,1);
  const before=w.events();
  w.story("E","A","B","C");
  assert.match(w.run("4").stderr,/outcome unknown/);
  assert.notEqual(w.run("4","batch","--retry","wrong").status,0);
  assert.deepEqual(w.events(),before);
  assert.equal(JSON.parse(w.run("4","batch","--check","--retry",token).stdout).voiceJobs,1);
  const retry=w.run("4","batch","--retry",token);
  assert.match(retry.stderr,/Retry saved/);
  assert.deepEqual(w.events().slice(before.length),["+B","-B"]);
  assert.equal(w.files(".pending").length,0);
  assert.notEqual(w.run("4","batch","--retry",token).status,0);
  assert.deepEqual(w.events().slice(before.length),["+B","-B"]);
  const resumed=w.run("4");
  assert.equal(resumed.status,0,resumed.stderr);
  assert.deepEqual(w.events().slice(-4),["+E","+C","-C","-E"]);
});

test("a bad limit fails before OpenAI, unrelated engines keep their own pacing",posix,t=>{
  const w=simulation(t);
  w.story("A","B");
  for(const width of ["0","5","1.5",""])assert.match(w.run(width).stderr,/VOICE_JOBS/);
  assert.deepEqual(w.events(),[]);
  assert.equal(w.run("7","batch","--voice-json",'{"engine":"stub"}').status,0);
  assert.deepEqual(w.events(),[]);
  assert.equal(voiceJobs("speechkit"),1);
});
