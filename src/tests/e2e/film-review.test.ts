import { filmMarkdown } from "../../film-markdown.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportSignals } from "../../export-signals.js";
import { FFMPEG } from "../../voice/audio.js";
import { recordingPath } from "../../voice/recorded.js";

const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));

test("a large change in a dissolve belongs to both scenes even after a smaller later movement", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-overlap-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const film = join(cwd, "mix.mp4");
  execFileSync(FFMPEG, ["-v", "error", "-f", "lavfi", "-i", "color=black:s=320x180:r=8:d=5",
    "-vf", "drawbox=color=white:t=fill:enable='gte(t,2.5)',drawbox=color=red:w=36:h=36:t=fill:enable='gte(t,4)'", film]);
  const { changes } = await exportSignals(film, [{start:0,end:3}, {start:2,end:5}], false);
  assert.ok(changes[0]!.fraction > 0.9);
  assert.deepEqual(changes[1], changes[0]);
});

test("only the production timeline names directed moves and their measured anchors", t => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-directed-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args],
    { cwd, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(cwd, ".home") } });
  writeFileSync(join(cwd, "panel.html"), '<body style="font:30px sans-serif"><p data-cinematic-target="origin">A</p><p id="orders" data-cinematic-target="detail">B</p></body>');
  const header = { frame:{width:640,height:360,fps:8}, voice:{engine:"stub",cps:12} };
  writeFileSync(join(cwd, "film.md"), filmMarkdown({...header, scenes:[{id:"panel",kind:"mechanism",
    material:{source:"panel.html"}, beats:[{text:"Same words here.",target:"origin",motion:"still"},
      {text:"Same words here.",target:"detail",motion:"highlight",moment:"arrival"}]}]}));
  writeFileSync(join(cwd, "story.md"), '# Test\nlang: en\nframe: ' + JSON.stringify(header.frame) + '\nvoice: ' + JSON.stringify(header.voice)
    + '\n\n## panel · page\npage: panel.html\noverlay: {"camera":[{"at":"b2","target":"#orders","move":0.5,"hold":1,"keep":true}]}\n\nSame words here.\n\n@moment arrival\nSame words here.\n');
  writeFileSync(join(cwd,"mixed.md"),filmMarkdown({...header, scenes:[
    {id:"first", kind:"proof",material:{source:"panel.html"},beats:[{text:"First panel.",target:"origin",motion:"still"}]},
    {id:"last", kind:"proof",material:{source:"panel.html"},beats:[{text:"Last panel.",target:"origin",motion:"still"},
      {text:"Visible detail.",target:"detail",motion:"highlight",moment:"arrival"}]}
  ]}).replace("## last", "## middle · page\npage: panel.html\n\nMiddle page.\n\n## last"));
  const preview = JSON.parse(run("animatic","mixed.md","--scene","last"));
  assert.deepEqual(preview.scenes,["middle","last"]);
  const mixed = JSON.parse(run("build","--details","mixed.md","--out","mixed.mp4"));
  const reading = JSON.parse(run("review","--source","mixed.md","--film","mixed.mp4","--json"));
  assert.deepEqual(mixed.scenes.map((s:{id:string}) => s.id), ["first","middle","last"]);
  assert.equal(reading.entries.find((e:{text:string}) => e.text.includes("highlight detail"))?.at, mixed.beats[3].start);
  assert.equal(mixed.scenes[2].start,mixed.scenes[1].end);
  for (const [source, expected] of [["film.md", "highlight detail"], ["story.md", "camera #orders"]]) {
    const build = JSON.parse(run("build","--details", "--source", source, "--out", "demo.mp4"));
    const review = (...args: string[]) => run("review", "--source", source, "--film", "demo.mp4", ...args);
    const plan = JSON.parse(review("--json"));
    assert.equal(plan.entries.find((e: {text:string}) => e.text.includes(expected))?.at, build.beats[1].start);
    assert.equal(plan.entries.find((e: {text:string}) => e.text === "arrival")?.at, build.beats[1].start);
    assert.doesNotMatch(review("--audience"), /highlight detail|#orders|arrival/);
  }
});

test("moving focus, effects and a selected Report action use film time without giving the reader hints", t => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-review-actions-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args],
    { cwd, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(cwd, ".home") } });
  writeFileSync(join(cwd, "page.html"), '<html data-sc-page><body style="font:30px sans-serif"><p class="from">A</p><p class="destination" id="later" data-at="b2">B</p></body></html>');
  const part = (id: string, when: string) => [
    '::::composition{id="' + id + '" title="Changes" kind="pipeline"}',
    ':::object{id="value" title="Result"}', "Start", ":::",
    '::cue{at="' + when + '" action="replace" target="value" value="End"}', "::::",
  ].join("\n");
  writeFileSync(join(cwd, "report.md"), "---\ntitle: Status\nlayout: dashboard\nmotion: expressive\n---\n"
    + part("other", "b6") + "\n" + part("selected", "b1@handoff"));
  writeFileSync(join(cwd, "story.md"), [
    "# Changes", "lang: en", 'frame: {"width":640,"height":360,"fps":5,"scale":1}', 'voice: {"engine":"stub","cps":12}',
    "", "## step · page", "page: page.html", "focus: .from @ 5% | .destination @ b2", "spotFrom: b2", "flash: b2",
    "", "First line.", "", "Second line.", "", "## turn · report", "report: report.md", "target: [data-composition-id=selected]",
    "zoom: 1", "spotFrom: none", "", "First line.", "", "@moment handoff", "Second line.", "",
    "## board · slides.compare", "title: Board", "left: A :: first", "right: B :: second", "at: 0.6 1.6", "", "Here are the two choices on the screen.", "",
  ].join("\n"));
  const build = JSON.parse(run("build","--details", "--out", "demo.mp4"));
  const review = (...flags: string[]) => run("review", "--film", "demo.mp4", ...flags);
  const items = JSON.parse(review("--json")).entries;
  const time = (text: string) => items.find((e: {text:string}) => e.text === text)?.at;
  assert.equal(time("focus .destination"), build.beats[1].start);
  assert.equal(time("flash"), build.beats[1].start);
  assert.equal(time("selected replace value"), build.beats[3].start);
  assert.equal(time("other replace value"), undefined);
  assert.equal(time("spot on"), build.beats[1].start);
  assert.equal(time("spot off"), build.scenes[1].start);
  assert.equal(time("cue later"), build.beats[1].start);
  for (const [action, offset] of [["left", 0.6], ["right", 1.6]] as const) {
    const cue = items.find((e: {text:string}) => e.text.startsWith("cue " + action + " "));
    assert.ok(Math.abs(cue?.at - build.scenes[2].start - offset) < 0.001, action);
  }
  assert.doesNotMatch(review("--audience"), /destination|flash|replace value|handoff|cue later|spot on|spot off|cue right/);
});

test("a silent page carries sampled changes into a blind retelling without exposing production hints", () => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-review-"));
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args],
    { cwd, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(cwd, ".home") } });
  try {
    writeFileSync(join(cwd, "page.html"), `<!doctype html><html data-sc-page><body style="font:30px sans-serif">
      <span hidden>secret hidden</span><span style="opacity:0">secret faded</span>
      <span style="position:absolute;left:900px">secret clipped</span>
      <div style="width:115px;height:36px;overflow:hidden">first line secret wrapped text</div>
      <span style="background:linear-gradient(red,blue);background-clip:text;color:transparent">Fine</span>
      <span id="answer">Later</span><div id="state"></div><script>
      window.renderAt = t => {
        document.body.style.background = t < 1 ? 'white' : '#2266ff';
        document.querySelector('#answer').style.color = t < 1 ? 'transparent' : 'black';
        document.querySelector('#state').textContent = t < 1 ? 'Waiting' : 'Ready';
      }</script></body></html>`);
    const scenes = ["first-secret", "second-secret", "third-secret", "fourth-secret"].map(id =>
      "## " + id + " · page\npage: page.html\ntransition: cut\nfade: none\nduration: 2.4\n");
    writeFileSync(join(cwd, "story.md"), '# secret brief\nlang: en\nframe: {"width":320,"height":180,"fps":10,"scale":1}\n'
      + 'captions: {"style":"none"}\n\n' + scenes.join("\n") + "\nsecret unvoiced text\n");
    run("build","--details", "--narration", "silent", "--out", "demo.mp4");
    const review = (...flags: string[]) => run("review", "--film", "demo.mp4", ...flags);
    const focus = review("--around", "second-secret");
    assert.match(focus, /first-secret/);
    assert.match(focus, /third-secret/);
    assert.doesNotMatch(focus, /fourth-secret/);
    assert.match(focus, /picture \| still/);
    assert.match(focus, /picture \| abrupt change/);
    const blind = review("--audience", "--json");
    assert.doesNotMatch(blind, /secret|page\.html|voice match|outputMd5|sampled change|LUFS/i);
    assert.match(blind, /Waiting.*Ready/);
    const screens = JSON.parse(blind).entries.filter((e: { channel: string }) => e.channel === "screen");
    assert.match(screens[0].text, /Fine/);
    assert.doesNotMatch(screens[0].text, /Later/);
    assert.match(screens[1].text, /Later/);
    assert.ok(screens[1].at >= 1);
    assert.match(blind, /No audio stream/);
    appendFileSync(join(cwd, "demo.mp4"), "changed");
    const stale = spawnSync(process.execPath, [entry, "review", "--film", "demo.mp4"], { cwd, encoding: "utf8" });
    assert.equal(stale.status, 2);
    assert.match(stale.stderr, /export differs/);
    assert.equal(stale.stdout, "");
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("reframed pages and unvoiced video preserve separate screen titles and subtitles", t => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-review-layers-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args],
    { cwd, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(cwd, ".home") } });
  execFileSync(FFMPEG, ["-v", "error", "-f", "lavfi", "-i", "color=c=red:r=5:s=320x180:d=3", join(cwd, "clip.mp4")]);
  writeFileSync(join(cwd, "panel.html"), "<!doctype html><body style=\"display:grid;place-items:center;height:98vh;font:40px sans-serif\"><div>42</div></body>");
  writeFileSync(join(cwd, "story.md"), `# Layer
lang: en
voice: {"engine":"stub","cps":15}
frame: {"width":640,"height":360,"fps":5,"scale":1}
captions: {"style":"subtitle","everywhere":true}

## panel · page
page: panel.html
overlay: {"titles":[{"at":0.1,"text":"The board","style":"slam","hold":2.5,"position":"top"}]}

Today we shipped orders.

## clip · video
file: clip.mp4
duration: 3
overlay: {"titles":[{"at":0.1,"text":"Next step","style":"slam","hold":2.5}]}
`);
  run("build","--details", "--format", "vertical", "--out", "demo.mp4");
  const entries: { channel: string; text: string }[] = JSON.parse(run("review", "--film", "demo.mp4", "--audience", "--json")).entries;
  const textOf = (channel: string) => entries.filter(e => e.channel === channel).map(e => e.text).join(" ");
  assert.equal(textOf("caption"), "Today we shipped orders.");
  assert.match(textOf("screen"), /42.*The board.*Next step/u);
});

test("matching a recording does not transcribe its words or conflate quiet with the script", () => {
  const cwd = mkdtempSync(join(tmpdir(), "sc-review-voice-"));
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args],
    { cwd, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(cwd, ".home") } });
  try {
    const voice = { engine: "recorded", dir: cwd };
    const words = "A scheduled recording.";
    execFileSync(FFMPEG, ["-v", "error", "-f", "lavfi", "-i", "sine=f=430:d=1:r=48000",
      "-af", "apad=pad_dur=1", recordingPath(words, voice)]);
    writeFileSync(join(cwd, "story.md"), "# Test\nlang: en\nvoice: " + JSON.stringify(voice) +
      '\nframe: {"width":320,"height":180,"fps":10,"scale":1}\n\n## signal · slides.chapter\ntitle: Sound\nbody: One note.\n\n' + words + "\n");
    run("build","--details", "--narration", "spoken", "--out", "demo.mp4");
    const review = run("review", "--film", "demo.mp4");
    assert.match(review, /voice script \| A scheduled recording/);
    assert.match(review, /voice match/);
    assert.match(review, /mix \| quiet/);
    assert.match(review, /No transcription/);
    assert.match(review, /loudest 400 ms/);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
