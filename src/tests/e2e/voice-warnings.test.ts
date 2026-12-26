import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { takeWarning, visibleVoiceNotice, warningLine } from "../../voice/notices.js";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
const loader = new URL("../realtime-fixture.js", import.meta.url);

test("only recognised voice notices can enter the compact output", () => {
  assert.equal(takeWarning("voice-transcript-missing PRIVATE", "s1/b1"), undefined);
  const missing = takeWarning("voice-transcript-missing", "s1/b1")!;
  assert.equal(missing.advisory, true);
  assert.ok(visibleVoiceNotice(warningLine(missing)));
  assert.ok(!visibleVoiceNotice(warningLine(missing) + " PRIVATE"));
});

test("one Live recording warns at every beat, including cached and pitched playback",
  {skip:process.platform === "win32"}, t => {
    const cwd = mkdtempSync(join(tmpdir(),"sc-voice-notices-"));
    t.after(() => rmSync(cwd,{recursive:true,force:true}));
    const file = (name:string) => join(cwd,name);
    writeFileSync(file(".env"),"OPENAI_API_KEY=test-personal-openai\n");
    writeFileSync(file("slide.html"),"<html data-sc-page><body>Hello</body></html>");
    const story = [
      "# Voice", "lang: ru", 'frame: {"width":640,"height":360,"fps":10,"scale":1}', "sound: false",
      'voice: {"engine":"openai","name":"marin"}', "", "## private-reveal · motion.reveal",
      "material:", "  source: slide.html", "", "Как дела?", "", "Как дела?",
    ].join("\n");
    writeFileSync(file("story.md"),story);
    const run = (operation:string, mode:string, ...flags:string[]) =>
      spawnSync(process.execPath,[cli,operation,"story.md","--narration","spoken","--allow-paid",...flags],{
        cwd,encoding:"utf8",env:{
          PATH:process.env.PATH, LANG:"en", HOME:process.env.HOME,
          PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH,
          NODE_OPTIONS:"--experimental-loader="+loader.href, TEST_TAKE:mode,
        }});
    const id = "voice-transcript-mismatch";
    const locations = ["s1/b1","s1/b2"];
    const privateData = /private-reveal|Как дела|погода|marin|test-personal-openai/;
    function notices(stderr:string) {
      const lines = stderr.split("\n").filter(line => line.startsWith("warning ["+id+"]"));
      assert.deepEqual(lines.map(line => line.split(" ")[2]),locations,stderr);
      assert.doesNotMatch(lines.join("\n"),privateData);
    }
    const fresh = run("build","answer","--keys-only");
    assert.equal(fresh.status,0,fresh.stderr);
    notices(fresh.stderr);
    assert.doesNotMatch(fresh.stderr,privateData);
    const {keys,warnings} = JSON.parse(fresh.stdout);
    assert.equal(keys[0].beats[0].key,keys[0].beats[1].key);
    assert.equal(warnings[0].id,id);
    assert.deepEqual(warnings[0].locations,locations);
    assert.doesNotMatch(JSON.stringify(warnings),privateData);

    const pitched = run("build","disconnect","--keys-only","--voice-json",'{"engine":"openai","name":"marin","pitch":2}');
    assert.equal(pitched.status,0,pitched.stderr);
    notices(pitched.stderr);
    assert.notEqual(JSON.parse(pitched.stdout).keys[0].beats[0].key,keys[0].beats[0].key);
    assert.deepEqual(JSON.parse(pitched.stdout).warnings,warnings);
    const draft = run("build","disconnect","--only","private-reveal");
    assert.equal(draft.status,0,draft.stderr);
    notices(draft.stderr);
    const result = JSON.parse(draft.stdout);
    assert.equal(result.status,"draft");
    assert.deepEqual(result.warnings.find((w:{id:string}) => w.id === id), warnings[0]);
    assert.doesNotMatch(JSON.stringify(result.issues),/voice-transcript/);
    const details = run("build","disconnect","--only","private-reveal","--details");
    assert.equal(details.status,0,details.stderr);
    notices(details.stderr);
    const rows = JSON.parse(details.stdout).warnings.filter((w:{id:string}) => w.id === id);
    assert.deepEqual(rows.map((w:{location:string;advisory:boolean}) => [w.location,w.advisory]),
      locations.map(location => [location,true]));
    assert.doesNotMatch(JSON.stringify(rows),privateData);
    const preview = run("animatic","disconnect");
    assert.equal(preview.status,0,preview.stderr);
    notices(preview.stderr);
    const calls = () => readFileSync(file("requests"),"utf8").trim().split("\n").filter(line => JSON.parse(line).url).length;
    assert.equal(calls(),1);

    writeFileSync(file("story.md"),story+"\n\nНовая фраза.");
    const blocked = run("build","disconnect");
    assert.equal(JSON.parse(blocked.stdout).status,"blocked");
    assert.equal(calls(),2);
    notices(blocked.stderr);
  });
