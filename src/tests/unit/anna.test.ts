import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { parseLoudnorm } from "../../voice/audio.js";
import { sameSpeech } from "../../voice/transcript.js";

const cli=fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
const loader=new URL("../realtime-fixture.js",import.meta.url);
const privateId="voice_privateExample";
const instructions="Local sample delivery.";
const profile={model:"gpt-live-1.1",voiceId:privateId,instructions,preset:"anna-20"};
const privateText=/voice_privateExample|Local sample delivery|test-personal-openai/;
const posix={skip:process.platform==="win32"};

function workspace(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),"private-voice-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const config=join(dir,".config","agentic-screencast");
  mkdirSync(config,{recursive:true,mode:0o700});
  const defaults=join(config,"defaults.json");
  const folder=join(config,"anna");
  mkdirSync(folder,{mode:0o700});
  const file=join(folder,"profile.json");
  const story=join(dir,"story.md");
  const requests=join(dir,"requests");
  const cache=join(dir,".agentic-screencast","cache");
  const source=(header="")=>writeFileSync(story,["# Story",header,"","## sample · slides.hero","title: Testing","","Как дела?"].join("\n"));
  writeFileSync(join(dir,".env"),"OPENAI_API_KEY=test-personal-openai\n");
  const run=(mode:string,...args:string[])=>{
    const entry=args[0]==="synth"?fileURLToPath(new URL("../../voice-cli.js",import.meta.url)):cli;
    const r=spawnSync(process.execPath,[entry,...args],{cwd:dir,encoding:"utf8",
      env:{PATH:process.env.PATH,HOME:dir,USERPROFILE:dir,LANG:"en",TEST_TAKE:mode,
        NODE_OPTIONS:"--experimental-loader="+loader.href}});
    assert.doesNotMatch(r.stdout+r.stderr,privateText);
    return r;
  };
  const ok=(...args:string[])=>{
    const result=run("tone",...args);
    assert.equal(result.status,0,result.stderr+result.stdout);
    return JSON.parse(result.stdout);
  };
  const save=(p:unknown)=>writeFileSync(file,JSON.stringify(p),{mode:0o600});
  return {dir,config,defaults,file,requests,story,source,cache,run,ok,save};
}

test("installed Anna affects only new films and keeps the personal data out of plans and starters",posix,t=>{
  const w=workspace(t);
  w.source();
  w.save(profile);
  assert.equal(w.ok("build","--check").voice.engine,"stub");
  assert.ok(w.ok("voices","--engine","openai").includes("Анна"));
  for(const [i,flags] of [[],["--cinematic"],["--title","Test"],["--title","Test","--cinematic"]].entries()){
    const out=i+"/story.md";
    w.ok("new","reel","--out",out,...flags);
    const body=readFileSync(join(w.dir,out),"utf8");
    assert.match(body,/Анна/);
    assert.doesNotMatch(body,privateText);
    assert.equal(w.ok("build","--check",out).voice.name,"Анна");
  }
  w.ok("new","reel","--no-defaults","--out","free.md");
  assert.equal(w.ok("build","--check","free.md").voice.engine,"stub");
  w.ok("new","pitch","--cinematic","--no-defaults","--out","bakery/story.md");
  assert.equal(w.ok("build","--check","bakery/story.md","--only","value").voice.engine,"stub");
  w.ok("new","reel","--voice-json",'{"engine":"stub"}',"--out","choice.md");
  assert.equal(w.ok("build","--check","choice.md").voice.engine,"stub");
  w.source('voice: {"engine":"openai","name":"Анна"}');
  const check=w.ok("build","--check");
  assert.equal(check.requiresPaidFlag,true);
  assert.equal(check.voice.model,profile.model);
  assert.match(w.run("tone","build","--keys-only").stderr,/allow-paid/);
  chmodSync(w.file,0o644);
  assert.equal(w.run("tone","build","--check").status,2);
  assert.equal(w.ok("build","--check","--voice-json",'{"engine":"stub"}').voice.engine,"stub");
  assert.ok(!existsSync(w.requests));
});

test("private project defaults pin a safe reference and cannot silently select a changed voice",posix,t=>{
  const w=workspace(t);
  const voice={engine:"openai",model:profile.model,name:privateId,instructions};
  const save=(name:string)=>writeFileSync(w.defaults,JSON.stringify({voice:{...voice,name},format:"square"}));
  save(privateId);
  w.save(profile);
  w.ok("new","reel");
  const body=readFileSync(w.story,"utf8");
  assert.doesNotMatch(body,privateText);
  const plan=w.ok("build","--check");
  assert.equal(plan.voice.name,"local");
  assert.equal(plan.width,1080);
  save("voice_changed");
  assert.equal(w.run("tone","build","--keys-only","--allow-paid").status,2);
  assert.ok(!existsSync(w.requests));
  assert.equal(w.ok("build","--check","--voice-json",'{"engine":"stub"}').voice.engine,"stub");
  save(privateId);
  assert.deepEqual(w.ok("build","--check"),plan);
});

test("a symlink cannot supply the local voice",posix,t=>{
  const w=workspace(t);
  w.source('voice: {"engine":"openai","name":"Анна"}');
  writeFileSync(w.defaults,JSON.stringify(profile),{mode:0o600});
  symlinkSync(w.defaults,w.file);
  assert.equal(w.run("tone","build","--keys-only","--allow-paid").status,2);
  assert.ok(!existsSync(w.requests));
});

test("loudnorm readings survive trailing FFmpeg statistics but incomplete reports are rejected",()=>{
  const log='[Parsed_loudnorm_5 @ 0x1234]\n{\n "input_i" : "-20.23",\n "input_tp" : "-14.75"\n}';
  const stats="\n[out#0/null @ 0x1234] video:0KiB audio:415KiB\nsize=N/A time=00:00:01.10";
  assert.deepEqual(parseLoudnorm(log+stats),{input_i:"-20.23",input_tp:"-14.75"});
  assert.equal(parseLoudnorm(log.slice(0,-1)+stats),undefined);
  assert.equal(parseLoudnorm('{"input_i":"-20.23"}'),undefined);
});

test("profile transport, cache identity and full transcript use the ordinary paid request path",posix,t=>{
  const w=workspace(t);
  w.source('voice: {"engine":"openai","name":"Анна"}');
  const args=["build","--keys-only","--allow-paid"];
  w.save(profile);
  const result=w.ok(...args);
  const sent=()=>readFileSync(w.requests,"utf8").trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(sent()[1].session.audio.output.voice.id,privateId);
  assert.equal(sent()[1].session.model,profile.model);
  assert.ok(sent()[1].session.instructions.includes(instructions));
  assert.equal(sent()[1].session.store,false);
  const entries=()=>readdirSync(w.cache).filter(f=>f.endsWith(".wav.json"));
  const files=entries();
  assert.equal(files.length,1);
  const meta=readFileSync(join(w.cache,files[0]!),"utf8");
  assert.doesNotMatch(meta,privateText);
  assert.equal(JSON.parse(meta).voice,"Анна");
  assert.ok(JSON.parse(meta).duration>.5);
  assert.equal(w.run("disconnect",...args).status,0);
  assert.equal(sent().length,4);
  for(const change of [{instructions:"Quieter."},{voiceId:"voice_another"},{preset:undefined},{model:undefined}]){
    w.save({...profile,...change});
    const next=w.ok(...args);
    assert.notDeepEqual(next.keys,result.keys);
  }
  assert.equal(entries().length,5);
  assert.equal(sent().findLast(row=>row.session).session.model,"gpt-live-1.2");
  w.save({...profile,model:"gpt-live-1.2"});
  assert.equal(w.run("disconnect",...args).status,0);
  for(const mode of ["answer","extra","missing"]){
    w.save({...profile,instructions:mode});
    const saved=w.run(mode,...args);
    assert.equal(saved.status,0,saved.stderr);
    assert.equal(JSON.parse(saved.stdout).warnings[0].id,mode==="missing"?"voice-transcript-missing":"voice-transcript-mismatch");
  }
  for(const mode of ["wrong-voice","disconnect"]){
    w.save({...profile,instructions:mode});
    const failed=w.run(mode,...args);
    assert.notEqual(failed.status,0);
    const count=sent().length;
    assert.match(w.run(mode,...args).stderr,/outcome unknown/);
    assert.equal(sent().length,count);
    assert.equal(entries().length,8);
  }
});

test("the entire utterance matters, including integer signs, fractions and units",()=>{
  assert.ok(!sameSpeech("пять",".5"));
  assert.ok(!sameSpeech("девяносто","90°"));
  assert.ok(sameSpeech("пять","5."));
  assert.ok(sameSpeech("сто двадцать три","123"));
  assert.ok(!sameSpeech("сто двадцать три","100, 23"));
  for(const mark of ["≤","<",">","≈","=","~","$","€"])assert.ok(!sameSpeech("десять",mark+"10"));
  for(const [a,b] of [["тысячу триста двадцать четыре","1324"],["триста одну","301"],["тысяча","1000"],
    ["всего семьсот двенадцать штук","Всего 712 штук."],["Всё решено!","все решено"]])assert.ok(sameSpeech(a!,b!));
  for(const b of ["1323","124","три тысячи","-1324","1324.7","1324 раза","1324%","01324",""])assert.ok(!sameSpeech("тысячу триста двадцать четыре",b));
  for(const b of ["-10","+10","10%","10.0","−10","Сегодня 10","10 тысяч"])assert.ok(!sameSpeech("10",b));
  assert.ok(!sameSpeech("1.2","1 2"));
  assert.ok(!sameSpeech("1.2","1,2"));
  assert.ok(!sameSpeech("два слова","два"));
});

test("a missing decimal point always warns on the cached take",posix,t=>{
  const w=workspace(t);
  w.source('voice: {"engine":"openai","name":"marin","model":"gpt-realtime-2.1-mini"}');
  writeFileSync(w.story,readFileSync(w.story,"utf8").replace("Как дела?","пять"));
  const run=w.run("fraction","build","--keys-only","--allow-paid");
  assert.equal(run.status,0,run.stderr);
  assert.match(run.stderr,/voice-transcript-mismatch/);
  assert.ok(readdirSync(w.cache).some(name=>name.endsWith(".wav")));
});

for(const live of [true,false])test("implicit and explicit Live "+(live?"profile":"built-in")+" requests share audio and uncertain receipts",posix,t=>{
  const w=workspace(t);
  const direct=live?{engine:"openai",name:privateId,instructions}:{engine:"openai",name:"marin"};
  writeFileSync(w.defaults,JSON.stringify({voice:direct}),{mode:0o600});
  w.ok("new","reel");
  const saved=readFileSync(w.story,"utf8").match(/^voice: .*$/m)![0];
  w.source(saved);
  const spelling={...direct,model:"gpt-live-1.2"};
  const args=["build","--keys-only","--allow-paid"];
  const variant=[...args,"--voice-json",JSON.stringify(spelling)];
  w.ok(...args);
  const first=readFileSync(w.requests,"utf8");
  assert.equal(w.run("disconnect",...variant).status,0);
  assert.equal(readFileSync(w.requests,"utf8"),first);
  writeFileSync(w.story,readFileSync(w.story,"utf8").replace("Как дела?","Другая фраза"));
  const lost=w.run("disconnect",...variant);
  const token=lost.stderr.match(/--retry ([\w-]+)/)?.[1];
  assert.ok(token);
  const sent=readFileSync(w.requests,"utf8");
  const recheck=w.run("disconnect",...args);
  assert.ok(recheck.stderr.includes(token!));
  assert.equal(readFileSync(w.requests,"utf8"),sent);
});

test("the direct voice adapter respects Live choices and still rejects an invalid Realtime voice",posix,t=>{
  const w=workspace(t);
  const direct={engine:"openai",name:privateId,model:profile.model,instructions};
  writeFileSync(w.defaults,JSON.stringify({voice:direct}),{mode:0o600});
  w.ok("new","reel");
  const alias=JSON.parse(readFileSync(w.story,"utf8").match(/^voice: (.*)$/m)![1]!);
  const synth=(voice:object)=>w.run("tone","synth","--voice-json",JSON.stringify(voice),"--text","Как дела?","--out","take.wav");
  assert.notEqual(synth({engine:"openai",name:"willow",model:"gpt-realtime-2.1-mini"}).status,0);
  assert.ok(!existsSync(w.requests));
  for(const v of [direct,{...direct,name:"willow"},alias]){
    const r=synth(v);
    assert.equal(r.status,0,r.stderr);
  }
});
