import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { renameSync } from "node:fs";
import { FFMPEG, FFPROBE } from "../../voice/audio.js";

function workspace(t: TestContext, model?:string, trace=false) {
  const dir = mkdtempSync(join(tmpdir(), "openai-take-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const loader = new URL("../realtime-fixture.js", import.meta.url);
  const key = join(dir, ".env");
  writeFileSync(key, "OPENAI_API_KEY=test-personal-openai\nCLOUD_KEY=test-other\n");
  writeFileSync(join(dir, "story.md"), [
    "# Film", "voice: "+JSON.stringify({engine:"openai",name:"marin",model}), "",
    "## intro · slides.number", "values: 1 :: result", "", "Как дела?",
  ].join("\n"));
  const run = (mode = "", ...flags:string[]) => spawnSync(process.execPath, [cli, "build", "--keys-only", "--allow-paid",...flags], {
    cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, LANG: "en", TEST_TAKE: mode,
      AGENTIC_SCREENCAST_VOICE_TRACE:trace?"1":undefined, NODE_OPTIONS: "--experimental-loader=" + loader.href },
  });
  const cache = join(dir, ".agentic-screencast/cache");
  const traces=join(dir,".config","agentic-screencast","voice-traces");
  return { dir, run, cache, key, traces, requests: () => readFileSync(join(dir, "requests"), "utf8").trim().split("\n") };
}

test("GPT-Live sends the selected voice and performance, checks words and saves only the spoken interval",
  { skip:process.platform === "win32" }, t => {
    const w = workspace(t);
    const source = join(w.dir,"story.md");
    const voice = {engine:"openai",model:"gpt-live-1.1",name:"voice_example",instructions:"Natural conversational Russian."};
    writeFileSync(source,readFileSync(source,"utf8").replace(/^voice: .*$/m,"voice: " + JSON.stringify(voice)));
    const result = w.run();
    assert.equal(result.status,0,result.stderr);
    const [connection,start,silence,close] = w.requests().map(line=>JSON.parse(line));
    assert.deepEqual(connection,{url:"wss://api.openai.com/v1/live/sessions",authorized:true,leaked:false});
    assert.equal(start.session.model,voice.model);
    assert.deepEqual(start.session.audio.output.voice,{id:voice.name});
    assert.ok(start.session.instructions.includes(voice.instructions));
    assert.equal(start.session.input[0].role,"developer");
    assert.match(start.session.input[0].content[0].text,/"Как дела\?"$/);
    assert.equal(silence.type,"session.input_audio.append");
    assert.equal(close.type,"session.close");
    const wav = readdirSync(w.cache).find(file=>file.endsWith(".wav.json"))!;
    const saved = JSON.parse(readFileSync(join(w.cache,wav),"utf8"));
    assert.equal(saved.model,voice.model);
    assert.equal(saved.usage.seconds,5);
    assert.equal(saved.duration,0.8);
    writeFileSync(source,readFileSync(source,"utf8").replace("Natural conversational","Expressive"));
    const changed = w.run("answer");
    assert.equal(changed.status,0,changed.stderr);
    assert.doesNotMatch(changed.stderr,/OpenAI trace/);
    assert.match(changed.stderr,/voice-transcript-mismatch/);
    assert.equal(readdirSync(w.cache).filter(file=>file.endsWith(".wav.json")).length,2);
    assert.ok(!existsSync(w.traces));
  });

const posix={skip:process.platform==="win32"};

test("120 silent Live frames trigger one reminder and a private 12-second recording, never a successful take",posix,t=>{
  const w=workspace(t,undefined,true);
  const result=w.run("silence");
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Silence before.*chunks=120 bytes=576000 peak=0 transcript=0 reminder=1/);
  assert.match(result.stderr,/phase=reminder chunks=40 bytes=192000/);
  const sent=w.requests().map(line=>JSON.parse(line));
  assert.equal(sent.filter(e=>e.url).length,1);
  const reminders=sent.filter(e=>e.type==="session.instructions.append");
  assert.equal(reminders.length,1);
  assert.equal(reminders[0].delegation_id,null);
  assert.match(reminders[0].content,/Как дела\?/);
  assert.equal(sent.at(-1).type,"session.close");
  const dirs=readdirSync(w.traces);
  assert.equal(dirs.length,1);
  const dir=join(w.traces,dirs[0]!);
  const wav=join(dir,"source.wav");
  const json=join(dir,"trace.json");
  assert.equal(statSync(dir).mode&0o777,0o700);
  assert.equal(statSync(json).mode&0o777,0o600);
  assert.equal(statSync(wav).mode&0o777,0o600);
  const trace=JSON.parse(readFileSync(json,"utf8"));
  assert.equal(trace.expected,"Как дела?");
  assert.equal(trace.signal,"silence");
  assert.equal(trace.transcript,"");
  assert.equal(trace.usage.seconds,12);
  assert.equal(trace.acknowledged,true);
  assert.equal(trace.outcome,"error");
  assert.deepEqual(execFileSync(FFMPEG,["-v","error","-i",wav,"-c:a","copy","-f","s16le","pipe:1"]),Buffer.alloc(576000));
  const files=readdirSync(w.cache);
  assert.equal(files.filter(f=>f.endsWith(".pending")).length,1);
  assert.ok(!files.some(f=>f.endsWith(".wav")));
  assert.match(w.run().stderr,/outcome unknown/);
  assert.equal(w.requests().length,sent.length);
  assert.deepEqual(readdirSync(w.traces),dirs);
});

test("a Live reminder can start speech, while a transcript or nonzero audio suppresses the reminder",posix,t=>{
  for(const mode of ["prompted","silent-words","noise"]){
    const w=workspace(t,undefined,true);
    const result=w.run(mode);
    const sent=w.requests().map(line=>JSON.parse(line));
    const count=sent.filter(e=>e.type==="session.instructions.append").length;
    assert.equal(count,mode==="prompted"?1:0);
    assert.equal(result.status===0,mode==="prompted",result.stderr);
    if(mode==="prompted") {
      assert.equal(JSON.parse(result.stdout).warnings,undefined);
      assert.match(result.stderr,/phase=acknowledged/);
    }
  }
});

test("a long Live script stays intact at startup and the single reminder fits the append limit",posix,t=>{
  const w=workspace(t);
  const path=join(w.dir,"story.md");
  const script="Hello ".repeat(400).trim();
  writeFileSync(path,readFileSync(path,"utf8").replace("Как дела?",script));
  const result=w.run("prompted");
  assert.equal(result.status,0,result.stderr);
  const events=w.requests().map(line=>JSON.parse(line));
  assert.ok(events[1].session.input[0].content[0].text.endsWith(JSON.stringify(script)));
  const reminders=events.filter(e=>e.type==="session.instructions.append");
  assert.equal(reminders.length,1);
  assert.ok(Buffer.byteLength(reminders[0].content)<=500);
  assert.match(reminders[0].content,/entire quoted line/);
  assert.equal(JSON.parse(result.stdout).warnings[0].id,"voice-transcript-mismatch");
});

test("a private trace captures the original signal and differing words without disclosing profile settings",posix,t=>{
  const w=workspace(t,undefined,true);
  const voice={engine:"openai",name:"voice_example",instructions:"Private delivery."};
  const args=["--voice-json",JSON.stringify(voice)];
  const result=w.run("answer",...args);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/OpenAI trace [\da-f-]+ phase=voice-transcript-mismatch /);
  const sidecar=readdirSync(w.cache).find(f=>f.endsWith(".wav.json"))!;
  const meta=readFileSync(join(w.cache,sidecar),"utf8");
  const dir=join(w.traces,JSON.parse(meta).traceId);
  const raw=readFileSync(join(dir,"trace.json"),"utf8");
  assert.doesNotMatch(raw+meta+result.stderr+result.stdout,/voice_example|Private delivery|test-personal-openai/);
  assert.doesNotMatch(meta+result.stderr+JSON.stringify(JSON.parse(result.stdout).warnings),/Как дела|погода/);
  const trace=JSON.parse(raw);
  assert.equal(trace.transcript,"Как погода?");
  assert.equal(trace.outcome,"warning");
  assert.equal(trace.reason,"voice-transcript-mismatch");
  const pcm=execFileSync(FFMPEG,["-v","error","-i",join(dir,"source.wav"),"-c:a","copy","-f","s16le","pipe:1"]);
  assert.equal(pcm.length,248000);
  assert.equal(pcm.subarray(0,24000).some(Boolean),false);
  assert.ok(pcm.subarray(24000,48000).some(Boolean));
  assert.equal(pcm.subarray(48000).some(Boolean),false);
  assert.equal(w.run("disconnect",...args).status,0);
  assert.equal(readdirSync(w.traces).length,1);
});

test("empty, broken, refused and interrupted Live attempts stay pending and cannot leak error text",posix,t=>{
  for(const mode of ["empty","broken","rejected","disconnect","lost-close","interrupted","step"]){
    const w=workspace(t,undefined,true);
    const result=w.run(mode);
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/outcome unknown/);
    const folder=join(w.traces,readdirSync(w.traces)[0]!);
    const data=readFileSync(join(folder,"trace.json"),"utf8");
    assert.doesNotMatch(data+result.stderr+result.stdout,/private-rejected|voice_example|test-personal-openai/);
    assert.equal(JSON.parse(data).outcome,"error");
    if(mode==="empty")assert.match(result.stderr,/Empty audio stream/);
    if(mode==="broken")assert.match(result.stderr,/Invalid audio frame/);
    if(mode==="step")assert.equal(JSON.parse(data).failure,"insufficient");
    if(mode==="lost-close")assert.equal(JSON.parse(data).failure,"disconnected-before-close");
    if(mode==="disconnect")assert.ok(existsSync(join(folder,"source.wav")));
    assert.ok(!readdirSync(w.cache).some(f=>f.endsWith(".wav")));
  }
});

test("unsafe diagnostic storage stops before claiming a request",posix,t=>{
  const w=workspace(t,undefined,true);
  mkdirSync(join(w.traces,".."),{recursive:true,mode:0o700});
  symlinkSync(w.dir,w.traces);
  const result=w.run();
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/private voice-traces/);
  assert.ok(!existsSync(join(w.dir,"requests")));
  assert.ok(!readdirSync(w.cache).some(f=>f.endsWith(".pending")));
});

test("default OpenAI uses Live 1.2, checks length and keeps explicit versions separate",
  { skip: process.platform === "win32" }, t => {
    const w = workspace(t);
    const path=join(w.dir,"story.md");
    const story=readFileSync(path,"utf8");
    writeFileSync(path,story.replace("Как дела?","А".repeat(3201)));
    assert.match(w.run().stderr,/3200/);
    writeFileSync(path,story);
    const result=w.run();
    assert.equal(result.status,0,result.stderr);
    const [connection,start]=w.requests().map(line=>JSON.parse(line));
    assert.equal(connection.url,"wss://api.openai.com/v1/live/sessions");
    assert.equal(start.session.model,"gpt-live-1.2");
    assert.equal(start.session.audio.output.voice,"marin");
    const older=w.run("","--voice-json",'{"engine":"openai","name":"marin","model":"gpt-live-1.1"}');
    assert.equal(older.status,0,older.stderr);
    const models=readdirSync(w.cache).filter(file=>file.endsWith(".wav.json"))
      .map(file=>JSON.parse(readFileSync(join(w.cache,file),"utf8")).model);
    assert.deepEqual(models.sort(),["gpt-live-1.1","gpt-live-1.2"]);
  });

test("explicit Realtime reads the selected beat, measures mono 48 kHz audio and reuses it without credentials",
  { skip: process.platform === "win32" }, t => {
    const w = workspace(t,"gpt-realtime-2.1-mini");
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
    const path = join(w.dir,"story.md");
    writeFileSync(path,readFileSync(path,"utf8").replace('"engine":"openai","name":"marin"','"name":"marin","engine":"openai"'));
    const old = createHash("md5").update(JSON.stringify(["Как дела?",{name:"marin",engine:"openai"}])).digest("hex");
    const paid = join(w.cache,old+".wav");
    renameSync(wav,paid);
    renameSync(wav+".json",paid+".json");
    const implicit=w.run("disconnect","--voice-json",'{"engine":"openai","name":"marin"}');
    assert.notEqual(implicit.status,0);
    assert.match(implicit.stderr,/gpt-realtime-2.1-mini.*gpt-live-1.2/);
    unlinkSync(w.key);
    const cached = w.run("disconnect");
    assert.equal(cached.status, 0, cached.stderr);
    assert.equal(w.requests().length, 2);
    // Before paid keys were sorted Realtime accepted rules, but had no model setting.
    const voice={engine:"openai",name:"marin",model:"gpt-realtime-2.1-mini",rules:"ru-latin"};
    writeFileSync(path,readFileSync(path,"utf8").replace(/^voice: .*$/m,"voice: "+JSON.stringify(voice)));
    assert.match(w.run("disconnect").stderr,/No key/);
    const spoken={name:"marin",rules:"ru-latin",engine:"openai"};
    const withRules=join(w.cache,createHash("md5").update(JSON.stringify(["Как дела?",spoken])).digest("hex")+".wav");
    renameSync(paid,withRules);
    renameSync(paid+".json",withRules+".json");
    const restored=w.run("disconnect");
    assert.equal(restored.status,0,restored.stderr);
    assert.equal(w.requests().length,2);
  });

test("Realtime saves usable takes with missing or changed words, preserving the warning on reuse",
  { skip: process.platform === "win32" }, t => {
    for (const mode of ["answer","missing"]) {
      const w=workspace(t,"gpt-realtime-2.1-mini");
      const result=w.run(mode);
      assert.equal(result.status,0,result.stderr);
      const id=mode==="missing"?"voice-transcript-missing":"voice-transcript-mismatch";
      assert.equal(JSON.parse(result.stdout).warnings[0].id,id);
      const cached=w.run("disconnect");
      assert.equal(cached.status,0,cached.stderr);
      assert.equal(JSON.parse(cached.stdout).warnings[0].id,id);
      assert.equal(w.requests().length,2);
    }
  });

test("Realtime refuses a disconnect, silence or incomplete response without caching or retry",
  { skip: process.platform === "win32" }, t => {
    for (const mode of ["disconnect","partial","silence","empty"]) {
      const w = workspace(t,"gpt-realtime-2.1-mini",true);
      const result = w.run(mode);
      assert.notEqual(result.status, 0);
      const trace=JSON.parse(readFileSync(join(w.traces,readdirSync(w.traces)[0]!,"trace.json"),"utf8"));
      assert.equal(trace.failure,mode==="disconnect"?"disconnected":mode==="partial"?"response-incomplete":mode);
      if(mode==="disconnect"){
        assert.equal(trace.transcript,"Всё");
        assert.equal(trace.partialTranscript,true);
        assert.doesNotMatch(result.stderr,/Всё/);
      }
      assert.match(result.stderr, mode==="silence"?/Silence before/:mode==="empty"?/Empty audio/:/No complete recording/);
      assert.deepEqual(readdirSync(w.cache).filter(file => file.endsWith(".wav")), []);
      const retry = w.run(mode);
      assert.match(retry.stderr,/outcome unknown/);
      assert.equal(w.requests().length,2);
    }
  });
