import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { renameSync } from "node:fs";
import { FFPROBE } from "../../voice/audio.js";

function workspace(t: TestContext, model?:string) {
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
      NODE_OPTIONS: "--experimental-loader=" + loader.href },
  });
  const cache = join(dir, ".agentic-screencast/cache");
  return { dir, run, cache, key, requests: () => readFileSync(join(dir, "requests"), "utf8").trim().split("\n") };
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
    assert.match(start.session.input[0].content[0].text,/<say>Как дела\?<\/say>/);
    assert.equal(silence.type,"session.input_audio.append");
    assert.equal(close.type,"session.close");
    const wav = readdirSync(w.cache).find(file=>file.endsWith(".wav.json"))!;
    const saved = JSON.parse(readFileSync(join(w.cache,wav),"utf8"));
    assert.equal(saved.model,voice.model);
    assert.equal(saved.usage.seconds,5);
    assert.equal(saved.duration,0.8);
    writeFileSync(source,readFileSync(source,"utf8").replace("Natural conversational","Expressive"));
    const failed = w.run("answer");
    assert.match(failed.stderr,/Transcript missing or different/);
    assert.deepEqual(readdirSync(w.cache).filter(file=>file.endsWith(".wav.json")),[wav]);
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

test("OpenAI refuses a spoken answer, missing transcript, disconnect or incomplete response without caching or retry",
  { skip: process.platform === "win32" }, t => {
    for (const [index, mode] of ["answer", "missing", "disconnect", "partial"].entries()) {
      const w = workspace(t,"gpt-realtime-2.1-mini");
      const result = w.run(mode);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, index < 2 ? /Transcript missing or different/ : /No complete recording/);
      assert.deepEqual(readdirSync(w.cache).filter(file => file.endsWith(".wav")), []);
      const retry = w.run(mode);
      assert.match(retry.stderr,/outcome unknown/);
      assert.equal(w.requests().length,2);
    }
  });
