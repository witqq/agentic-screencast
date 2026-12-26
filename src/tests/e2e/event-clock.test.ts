import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSource, toPitch } from "../../source.js";
import { generate } from "../../generate.js";
import { previewScene } from "../../scene-preview.js";
import { planStrip } from "../../strip.js";
import { overlayEnd } from "../../overlay.js";
import { levelDb, pcm, RATE } from "../../mix.js";
import { ff, FFMPEG } from "../../voice/audio.js";
import { childFailure } from "../support.js";

function project(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "sc-event-clock-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const file = (name:string) => join(dir, name);
  const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const run = (action:string, ...args:string[]) => spawnSync(process.execPath, [entry, action, "story.md", ...args], {
    cwd:dir, encoding:"utf8", env:{...process.env, AGENTIC_SCREENCAST_HOME:file("cache")},
  });
  const source = file("story.md");
  const write = (scene:string) => writeFileSync(source, ["# Events", "lang: en", 'voice: {"engine":"stub"}',
    'frame: {"width":480,"height":270,"fps":5,"scale":1}', "tail: 0", "",
    "## now · page", "page: page.html", "duration: 2", "zoom: 1", "spotFrom: none", "fade: none", scene].join("\n"));
  writeFileSync(file("page.html"), '<!doctype html><html data-sc-page><body style="background:black;margin:0"></body></html>');
  return { dir, file, source, write, run };
}

test("a percentage title and sound follow the same extended scene in preview, export and review", t => {
  const {dir, file, source, write, run} = project(t);
  ff(["-f","lavfi","-i","sine=frequency=600:duration=0.4",file("hit.wav")]);
  writeFileSync(file("CREDITS.md"), "hit.wav — local test signal");
  const title = (at:string) => 'overlay: ' + JSON.stringify({titles:[{text:"Together",at,hold:3}]});
  for (const [length, percent, start] of [[10,50,5], [8,50,4], [10,90,9], [10,100,10]]) {
    const at = percent + "%";
    write([title(at), "sfx: " + JSON.stringify([{at,file:"hit.wav"}]), "events: " + JSON.stringify([
      {id:"hold", at:0, duration:length},
    ])].join("\n"));
    const pitch = toPitch(parseSource(source));
    const preview = previewScene(pitch, 0, dir, 0, false);
    const strip = planStrip([preview], pitch, dir, {from:0, inspect:false}, false);
    assert.equal(pitch.scenes[0].overlay?.titles?.[0].at, start);
    assert.equal(preview.scene.overlay?.titles?.[0].at, start);
    assert.equal(strip.cues.find(cue => cue.kind === "sound")?.start, start);
    assert.ok(preview.duration >= overlayEnd(preview.scene.overlay!) + 0.25 - 1e-8);
    const film = file("result.mp4");
    const build = run("build", "--out", film, "--details");
    assert.equal(build.status, 0, childFailure(build));
    const receipt = JSON.parse(build.stdout);
    assert.equal(receipt.audio.sfx[0].at, start);
    assert.equal(receipt.scenes[0].end, preview.duration);
    assert.ok(readFileSync(receipt.result.timeline, "utf8").includes("0:" + String(start).padStart(2,"0") + ".00 planned | titles Together"));
    const audio = pcm(film);
    const level = (at:number) => levelDb(audio.subarray(Math.round(at * RATE) * 2, Math.round((at + 0.2) * RATE) * 2));
    assert.ok(level(start - 0.4) < -45 && level(start + 0.05) > -35);
    const lit = (at:number) => execFileSync(FFMPEG, ["-v","error","-ss",String(at),"-i",film,
      "-frames:v","1","-f","rawvideo","-pix_fmt","gray","-"]).filter(n => n > 80).length;
    assert.ok(lit(start - 0.2) < 30 && lit(start + 0.4) > 150 && lit(start + 2.6) > 150);
  }
  // The last fraction of a frame rounds up, shifting all percentage cues.
  const overlay = title("50%");
  write([overlay, 'sfx: [{"at":"50%","file":"hit.wav"}]', 'events: [{"id":"hold","at":0,"duration":8.1}]'].join("\n"));
  const pitch = toPitch(parseSource(source));
  const rounded = previewScene(pitch, 0, dir, 0, false);
  assert.equal(rounded.scene.overlay?.titles?.[0].at, 4.1);
  assert.equal(planStrip([rounded], pitch, dir, {from:0, inspect:false}, false).cues.find(c => c.kind === "sound")?.start, 4.1);
  write(overlay);
  assert.equal(previewScene(toPitch(parseSource(source)), 0, dir, 0, false).scene.overlay?.titles?.[0].at, 1);
  write('sfx: [{"at":"100%","file":"hit.wav"}]\nevents: [{"id":"show","at":0,"duration":10}]');
  assert.equal(previewScene(toPitch(parseSource(source)), 0, dir, 0, false).duration, 10.4);
});

test("a rounded title conflict blocks the whole voice queue on a page or a clip", { skip:process.platform === "win32" }, t => {
  const {dir, file, source} = project(t);
  const loader = new URL("../realtime-fixture.js", import.meta.url);
  const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  writeFileSync(file(".env"),"OPENAI_API_KEY=test-personal-openai\n");
  ff(["-f","lavfi","-i","color=gray:s=480x270:r=5:d=2",file("clip.mp4")]);
  const run = (material:string, second:number, ...flags:string[]) => {
    writeFileSync(source, ["# Check", "lang: en", 'frame: {"width":480,"height":270,"fps":5,"scale":1}',
      'voice: {"engine":"openai","name":"marin"}', "", "## first · " + material,
      material === "video" ? "file: clip.mp4" : "page: page.html", "duration: 2", "tail: 0",
      'events: [{"id":"show","at":0,"duration":10.5}]',
      "overlay: " + JSON.stringify({ titles:[{at:"50%",text:"Hi",hold:2.2},{at:second,text:"Bye",hold:2.2}] }),
      "", "## next · page", "page: page.html", "", "Как дела?"].join("\n"));
    return spawnSync(process.execPath,[entry, "build","story.md","--allow-paid", ...flags],{
      cwd:dir, encoding:"utf8", env:{ PATH:process.env.PATH, LANG:"en", HOME:process.env.HOME,
        PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH,
        NODE_OPTIONS:"--experimental-loader=" + loader.href, TEST_TAKE:"tone" },
    });
  };
  for (const material of ["page", "video"]) for (const flags of [[], ["--keys-only"]]) {
    const blocked = run(material, 7.67, ...flags);
    assert.notEqual(blocked.status, 0, childFailure(blocked));
    assert.match(blocked.stdout, /overlay.titles/);
    assert.equal(existsSync(file("requests")), false, childFailure(blocked));
  }
  const allowed = run("page", 7.75, "--keys-only");
  assert.equal(allowed.status, 0, childFailure(allowed));
  assert.equal(readFileSync(file("requests"),"utf8").split("\n").filter(line => line.includes('"url":')).length, 1);
});

test("the camera keeps its source anchor while titles, effects and music follow the longer playback", t => {
  const {dir,file,source,run} = project(t);
  ff(["-f","lavfi","-i","color=gray:s=480x270:r=10:d=4",file("take.mp4")]);
  ff(["-f","lavfi","-i","sine=frequency=480:duration=0.4",file("cue.wav")]);
  writeFileSync(file("CREDITS.md"), "cue.wav — local test signal");
  for (const [until, start] of [[3, 3.9], [3.8, 4.5]]) {
    writeFileSync(source, ["# Stop", "lang: en", 'frame: {"width":480,"height":270,"fps":10,"scale":1}',
      'voice: {"engine":"stub"}', "", "## shot · video", "file: take.mp4", "tail: 0", "fade: none",
      'events: [{"id":"show","at":0,"duration":1}]',
      "spotlight: " + JSON.stringify([{at:"25%", area:[0.15,0.15,0.2,0.2], slow:"stop", until}]),
      'overlay: {"titles":[{"at":"75%","text":"Hold","hold":3}]}',
      'music: {"at":"75%","file":"cue.wav"}', 'sfx: [{"at":"75%","file":"cue.wav"}]', "rgb: 75%"].join("\n"));
    const pitch = toPitch(parseSource(source));
    const preview = previewScene(pitch, 0, dir, 0, false);
    assert.equal(preview.scene.overlay?.camera?.[0].at, 1);
    assert.equal(preview.scene.speed?.[0] && "at" in preview.scene.speed[0] && preview.scene.speed[0].at, 1.8);
    assert.ok(Math.abs(preview.scene.overlay!.titles![0].at - start) < 1e-8);
    const strip = planStrip([preview], pitch, dir, {from:0, inspect:false}, false);
    for (const kind of ["music", "sound"]) assert.ok(Math.abs(strip.cues.find(c => c.kind === kind)!.start - start) < 1e-8);
    const result = run("build","--out","take-with-stop.mp4","--details");
    assert.equal(result.status, 0, childFailure(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.scenes[0].spotlights[0].at, 1);
    assert.equal(report.hits.rgb[0], start);
    assert.equal(report.audio.music.spans[0].start, start);
    assert.ok(Math.abs(report.audio.sfx[0].at - start) < 1e-8);
    const reading = readFileSync(report.result.timeline,"utf8");
    assert.match(reading, /0:01\.00 planned \| camera/);
    assert.ok(reading.includes("0:0" + start.toFixed(2) + " planned | titles Hold"), reading);
  }
});

test("an omitted take stays unread while the recorder names missing files and invalid authoring still fails", t => {
  const {file, source, write, run} = project(t);
  const scene = (extra:string) => write("\n## later · page\npage: page.html\nduration: 2\n" + extra);
  const wait = 'events: [{"id":"wait","at":0,"file":"missing.wav","text":"Hello"}]';
  scene(wait);
  const opts = {recording:true};
  const generated = generate(parseSource(source, opts), opts);
  assert.deepEqual(generated.skipped, [{id:"later",kind:"file",file:"missing.wav"}]);
  assert.deepEqual(generated.src.scenes.map(s => s.id), ["now"]);
  for (const selection of [["--scene","now"], ["--except","later"]]) {
    const result = run("frames", ...selection, "--at", "0.5s", "--out", file(selection[1] + ".png"));
    assert.equal(result.status, 0, childFailure(result));
    assert.deepEqual(JSON.parse(result.stdout).frames.map((frame:{scene:string}) => frame.scene), ["now"]);
  }
  const build = run("build","--only","now","--out","now.mp4");
  assert.equal(build.status, 0, childFailure(build));
  for (const selection of [[], ["--only","later"]]) {
    const refused = run("build", "--check", ...selection);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stdout, /missing\.wav/);
  }
  scene(wait + '\nsfx: [{"at":"@unknown","file":"missing-hit.wav"}]');
  assert.throws(() => parseSource(source, { onlyScene:"now" }), /Unknown event anchor/);
  scene(wait.replace('"at":0', '"at":"@wait.end"'));
  assert.throws(() => parseSource(source, { exceptScene:"later" }), /Cyclic event/);
  scene(wait.replace('"at":0', '"at":"@wait?", "typo":1'));
  assert.throws(() => parseSource(source, opts), /unknown field/);
  scene(wait.replace('"at":0', '"at":0,"length":0.1,"fadeOut":0.3'));
  assert.throws(() => parseSource(source, opts), /fadeOut exceeds/);
  scene(wait);
  writeFileSync(file("missing.wav"), "not audio");
  assert.doesNotThrow(() => parseSource(source, { onlyScene:"now" }));
  assert.throws(() => parseSource(source, { onlyScene:"later" }), /Cannot decode/);
});
