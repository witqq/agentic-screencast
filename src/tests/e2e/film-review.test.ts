import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FFMPEG } from "../../voice/audio.js";
import { recordingPath } from "../../voice/recorded.js";

const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));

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
    run("build", "--narration", "silent", "--out", "demo.mp4");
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
  run("build", "--format", "vertical", "--out", "demo.mp4");
  const blind = run("review", "--film", "demo.mp4", "--audience");
  assert.match(blind, /42/);
  assert.match(blind, /Today we shipped orders/);
  assert.match(blind, /The board/);
  assert.match(blind, /Next step/);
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
    run("build", "--narration", "spoken", "--out", "demo.mp4");
    const review = run("review", "--film", "demo.mp4");
    assert.match(review, /voice script \| A scheduled recording/);
    assert.match(review, /voice match/);
    assert.match(review, /mix \| quiet/);
    assert.match(review, /No transcription/);
    assert.match(review, /loudest 400 ms/);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
