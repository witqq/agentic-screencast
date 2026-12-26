import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { ff } from "../../voice/audio.js";
import { pcm, RATE } from "../../mix.js";
import { verifyDeliveryReport } from "../../delivery.js";
import { recordingPath } from "../../voice/recorded.js";
import { parseSource, visualScript } from "../../compiler.js";

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "sc-events-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [entry, ...args], {
    cwd:dir, encoding:"utf8", env:{ ...process.env, AGENTIC_SCREENCAST_HOME:join(dir, "home") },
  });
  const tone = (file:string, hz:number) => ff(["-f", "lavfi", "-i", "sine=sample_rate=48000:duration=1:frequency=" + hz, join(dir, file)]);
  writeFileSync(join(dir, "scene.html"), '<html data-sc-page><body style="font:30px sans-serif"><main>Waiting</main><script>'
    + 'window.renderAt=(t,timeline)=>{if(!timeline)return;const lines=timeline.active(t).filter(e=>e.speaker);'
    + 'document.querySelector("main").textContent=lines.map(e=>e.speaker+" "+e.levels.length).join(" / ")||"Waiting"};'
    + '</script></body></html>');
  return { dir, run, tone };
}

// A spectral projection distinguishes two voices even at the same start and level.
function amplitude(audio:Float32Array, hz:number, at:number) {
  let x = 0, y = 0;
  const frames = RATE / 20;
  for (let i = 0; i < frames; i++) {
    const phase = 2 * Math.PI * hz * i / RATE;
    const sample = audio[2 * (Math.round(at * RATE) + i)];
    x += sample * Math.cos(phase);
    y += sample * Math.sin(phase);
  }
  return Math.hypot(x, y) * 2 / frames;
}

test("the exported mix, page, grouped subtitles and delivery follow distinct local takes with identical words", async t => {
  const { dir, run, tone } = fixture(t);
  tone("a.wav", 400);
  tone("b.wav", 1200);
  tone("hit.wav", 2800);
  writeFileSync(join(dir, "CREDITS.md"), "a.wav b.wav hit.wav — local test signals");
  const events = [
    { id:"line-a", file:"a.wav", speaker:"A", text:"Hello", at:0.2, length:0.6, fadeOut:0.2,
      caption:{ group:"chorus", start:0.1, end:"@line-b.end+0.1" } },
    { id:"line-b", file:"b.wav", speaker:"B", text:"Hello", at:"@line-a", from:0.2, gain:-6, caption:{ group:"chorus" } },
    { id:"aside", file:"a.wav", speaker:"C", text:"Hidden words", at:"@line-b.end+0.2", length:0.3, caption:false },
  ];
  const path = join(dir, "story.md"), film = join(dir, "result.mp4");
  writeFileSync(path, ["# Test", "lang: en", 'frame: {"width":640,"height":360,"fps":10,"scale":1}',
    'captions: {"everywhere":true,"style":"subtitle","srt":true}', 'voice: {"engine":"stub"}', "",
    "## chorus · page", "page: scene.html", "duration: 1", "fade: none", "zoom: 1", "spotFrom: none",
    "events: " + JSON.stringify(events), 'sfx: [{"at":"@line-b.end","file":"hit.wav","length":0.15}]'].join("\n"));
  const build = run("build", "story.md", "--out", film, "--details");
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const report = JSON.parse(build.stdout);
  assert.deepEqual(report.beats, []);
  assert.equal(report.scenes[0].end, 1.9);
  assert.equal(report.audio.sfx[0].at, 1);
  const srt = readFileSync(join(dir, "result.srt"), "utf8").trim();
  assert.equal(srt, "1\n00:00:00,100 --> 00:00:01,100\nHello");
  const audience = readFileSync(report.result.audience, "utf8");
  assert.match(audience, /A 30 \/ B 40/);
  assert.match(audience, /Hello/);
  assert.doesNotMatch(audience, /Hidden words/);
  const samples = pcm(film);
  const a = amplitude(samples, 400, 0.4), b = amplitude(samples, 1200, 0.4);
  assert.ok(a > 0.01 && b > 0.01 && a / b > 1.7 && a / b < 2.3, "two takes at a 6 dB difference: " + [a, b]);
  assert.ok(amplitude(samples, 400, 0.74) < a * 0.4 && amplitude(samples, 1200, 0.86) > b * 0.8);
  assert.ok(amplitude(samples, 2800, 1.04) > 0.01 && amplitude(samples, 2800, 0.92) < 0.001);
  assert.ok(amplitude(samples, 400, 1.25) > 0.01, "a hidden caption must not silence the voice");
  const damaged = structuredClone(report);
  damaged.scenes[0].events[0].caption.end = 0.3;
  await assert.rejects(verifyDeliveryReport(path, film, damaged, true), /event or caption evidence/);
  tone("b.wav", 1600);
  const review = run("review", film);
  assert.notEqual(review.status, 0);
  assert.match(review.stderr, /Changed scene input: b\.wav/);
  const keys = run("build", "story.md", "--keys-only");
  assert.equal(keys.status, 0, keys.stdout + keys.stderr);
  assert.equal(JSON.parse(keys.stdout).keys[0].cached, false);
});

test("a bad local edit blocks a network voice before authorization or synthesis", t => {
  const { dir, run, tone } = fixture(t);
  tone("tone.wav", 440);
  tone("silent.wav", 0);
  writeFileSync(join(dir,"invalid.wav"), "not a recording");
  for (const [cue, reason] of [
    [{ file:"tone.wav", from:0.8, length:0.3 }, /past the end/],
    [{ file:"tone.wav", length:0.2, fadeOut:0.5 }, /fadeOut exceeds/],
    [{ file:"silent.wav" }, /silent/], [{ file:"invalid.wav" }, /Cannot decode/],
  ] as const) {
    writeFileSync(join(dir, "story.md"), ["# Test", 'voice: {"engine":"openai","name":"marin"}',
      "## test · page", "page: scene.html", "events: " + JSON.stringify([{ id:"bad", at:0, ...cue }]), "", "Narration."].join("\n"));
    const blocked = run("build", "story.md");
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stdout, reason);
    assert.doesNotMatch(blocked.stdout, /allow-paid/);
  }
});

test("an early gesture fits the actual narration and the shared SRT preserves two short lines", async t => {
  const { dir, run } = fixture(t);
  ff(["-f", "lavfi", "-i", "sine=sample_rate=48000:duration=2:frequency=550", recordingPath("Go.", { dir })]);
  const events = [
    { id:"gesture", at:"b1.end-1", duration:0.4, caption:{ group:"reply", text:"Спаси…\n…бо." } },
    { id:"finish", at:"@gesture.end", duration:0.5, caption:{ group:"reply" } },
  ];
  const path = join(dir, "story.md");
  writeFileSync(path, ["# Test", "lang: en", 'frame: {"width":640,"height":360,"fps":10,"scale":1}',
    "voice: " + JSON.stringify({engine:"recorded", dir}), 'captions: {"style":"none","srt":true}', "",
    "## reply · page", "page: scene.html", "events: " + JSON.stringify(events), "", "@moment signal", "Leave.", "~ Go."].join("\n"));
  writeFileSync(join(dir, "scene.html"), `<!doctype html><html data-sc-page><body>
    <main data-sc-object="hand">Wave</main><script>window.renderAt = (t,api) => {
      document.querySelector("main").hidden = !api.active(t).some(e => e.id === "gesture");
    }</script></body></html>`);
  const source = parseSource(path);
  const scene = (await visualScript(path, source)).scenes[0]!;
  assert.deepEqual(scene.timeline?.moments, [{ name: "signal", start: 0, end: 2 }]);
  assert.equal(scene.timeline?.events[0]?.start, 1);
  assert.ok(!("timeline" in (await visualScript(path, source, { audience: true })).scenes[0]!));
  const frames = run("frames", "story.md", "--strip", "--from", "0.8", "--to", "1.5", "--every", "0.2");
  assert.equal(frames.status, 0, frames.stderr);
  const strip = JSON.parse(frames.stdout);
  assert.equal(strip.estimated, false);
  assert.equal(strip.cues[0].timing, "measured");
  assert.deepEqual(strip.frames.map((f:{objects:{id:string}[]}) => f.objects.some(o => o.id === "hand")), [false,true,true,false]);
  const single = run("frames", "story.md", "--scene", "reply", "--at", "@gesture");
  assert.equal(single.status, 0, single.stderr);
  assert.equal(JSON.parse(single.stdout).frames[0].at, 1);
  const build = run("build", "story.md", "--out", "recorded.mp4", "--details");
  assert.equal(build.status, 0, build.stdout + build.stderr);
  assert.equal(JSON.parse(build.stdout).scenes[0].events[0].start, 1);
  assert.match(readFileSync(join(dir, "recorded.srt"), "utf8"), /00:00:01,000 --> 00:00:01,900\nСпаси…\n…бо\./);
  ff(["-f", "lavfi", "-i", "sine=sample_rate=48000:duration=0.5:frequency=550", recordingPath("Go.", { dir })]);
  await assert.rejects(visualScript(path, source), /gesture.*scene time/);
  const tooShort = run("frames", "story.md", "--strip");
  assert.notEqual(tooShort.status, 0);
  assert.match(tooShort.stderr, /gesture.*scene time/);
  const bad = run("build", "story.md", "--keys-only");
  assert.notEqual(bad.status, 0);
  assert.match(bad.stdout, /gesture.*scene time/);
});

test("event previews use prepared speech without invoking an external voice", async t => {
  const { dir, run } = fixture(t);
  const path = join(dir,"story.md"), sentinel = join(dir,"called");
  writeFileSync(join(dir,"probe.mjs"), "import {writeFileSync} from 'node:fs'; writeFileSync(" + JSON.stringify(sentinel) + ", 'called');");
  writeFileSync(path, ["# Prepared", 'frame: {"width":640,"height":360,"fps":10}',
    "voice: " + JSON.stringify({engine: "node " + join(dir,"probe.mjs"), cps:10}),
    'pronounce: {"say":{"OK":"01234567890123456789"}}', "", "## a · page", "page: scene.html",
    'events: [{"id":"done","at":"b1.end","duration":0.3}]', "", "OK"].join("\n"));
  const script = await visualScript(path, parseSource(path));
  assert.equal(script.scenes[0]!.timeline?.events[0]?.start, 2);
  const result = run("frames", "story.md", "--strip", "--from", "2", "--to", "2.1");
  assert.equal(result.status, 0, result.stderr);
  const strip = JSON.parse(result.stdout);
  assert.equal(strip.estimated, true);
  assert.equal(strip.frames[0].active[0].id, "done");
  assert.equal(existsSync(sentinel), false);
});
