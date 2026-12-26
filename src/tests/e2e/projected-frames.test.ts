import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
const build = fileURLToPath(new URL("../../build.js", import.meta.url));
const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "sc-projected-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (entry: string, ...args: string[]) => spawnSync(process.execPath, [entry, ...args], {
    cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") },
  });
  const put = (name: string, data: string) => writeFileSync(join(dir, name), data);
  const pixel = (file: string, x: number, y: number, time?: number) => execFileSync(ffmpeg, [
    "-v", "error", ...(time !== undefined ? ["-ss", String(time)] : []), "-i", join(dir, file),
    "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-",
  ]);
  return { dir, run, put, pixel };
}

test("a named moment and b2 select the first owned frame in the draft and the verified film", t => {
  const { run, put, pixel } = fixture(t);
  put("story.md", `# Frame ownership
lang: en
voice: {"engine":"stub","cps":20}
frame: {"width":320,"height":180,"fps":10}
captions: {"style":"none"}

## price · page
page: price.html
fade: none
speechAt: 0.02
events: [{"id":"answer","at":0.2,"duration":0.4}]

Twenty little words.

@moment answer-now
The answer is green.
`);
  put("price.html", '<!doctype html><html data-sc-page><style>body{margin:0;background:red}html[data-sc-moment=answer-now] body{background:lime}</style><body></body></html>');
  const rendered = run(cli, "build","--details", "--out", "film.mp4");
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.equal(JSON.parse(rendered.stdout).beats[1].localStart, 1.02);
  for (const timing of [[], ["--timing-from", "film.mp4"]]) {
    for (const [at, expected] of [["@answer-now", 11], ["b2", 11], ["@answer", 2], ["@answer.end-0.1", 5]] as const) {
      const result = run(cli, "frames", "--scene", "price", "--at", at, "--out", "price.png", ...timing);
      assert.equal(result.status, 0, result.stderr);
      const frame = JSON.parse(result.stdout).frames[0].frame;
      const [red, green] = pixel("price.png", 220, 90);
      assert.deepEqual({ frame, green: green > red }, { frame: expected, green: expected === 11 }, at);
    }
  }
});

test("take marks retain the first owned frame after a fractional intro and retiming", t => {
  const { dir, run, put } = fixture(t);
  execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=25:d=6",
    "-pix_fmt", "yuv420p", join(dir, "take.mp4")]);
  put("card.html", '<!doctype html><body style="font:40px system-ui;background:#ddefef">Is it saved?</body>');
  put("take.mp4.marks.json", JSON.stringify({ marks: { saved: 4, later: 4.0001, "save-done": 4, "save-1": 4 }, clicks: [] }));
  put("story.md", `# A receipt has its own clock
lang: en
voice: {"engine":"stub","cps":10}
frame: {"width":320,"height":180,"fps":25,"scale":1}
captions: {"style":"subtitle","everywhere":true}

## intro · page
page: card.html
duration: 2.4
fade: none

## v · video
file: take.mp4
from: 1
events: [{"id":"save","at":1.5,"duration":0.3}]
stills: @saved :: «green» | @later
speed: [{"from":0,"to":3,"rate":1.5}]
fade: none

Twenty little words.

@moment answer
The receipt turns green.
`);
  const built = run(cli, "build","--details", "--out", "film.mp4");
  assert.equal(built.status, 0, built.stderr);
  assert.equal(JSON.parse(built.stdout).scenes[1].start, 2.4);
  const frameAt = (at: string) => {
    const result = run(cli, "frames", "--scene", "v", "--at", at, "--timing-from", "film.mp4", "--out", "frame.png");
    assert.equal(result.status, 0, result.stderr);
    if (at === "@saved" || at === "@later") {
      const file = at === "@saved" ? "01-v-saved.png" : "02-v-later.png";
      assert.ok(readFileSync(join(dir, "film.stills", file)).equals(readFileSync(join(dir, "frame.png"))),
        `automatic still differs from verified extraction at ${at}`);
    }
    return JSON.parse(result.stdout).frames[0].frame;
  };
  const frames = ["@answer", "b2", "@saved", "@later"].map(frameAt);
  assert.deepEqual(frames, [50, 50, 50, 51]);
  for (const timing of [[], ["--timing-from", "film.mp4"]]) {
    const select = (at: string) => run(cli, "frames", "--scene", "v", "--at", at, "--out", "mark.png", ...timing);
    const mark = select("@save-done");
    assert.equal(mark.status, 0, mark.stderr);
    assert.equal(JSON.parse(mark.stdout).frames[0].at, 2);
    for (const at of ["@save-1", "@save-missing"]) {
      const rejected = select(at);
      assert.equal(rejected.status, 2, at);
      assert.match(rejected.stderr, /Missing or ambiguous event/);
    }
  }

  // The renderer compares the frame clock against the actual accumulated beat start.
  const source = readFileSync(join(dir, "story.md"), "utf8");
  put("take.mp4.marks.json", JSON.stringify({ marks: { saved: 4.4, later: 4.4001 }, clicks: [] }));
  for (const [line, beat, expected] of [["Twenty little words now.", "b2", 60], ["One two.\n\nOne two. Another", "b3", 61]] as const) {
    put("story.md", source.replace("Twenty little words.", line));
    const replay = run(cli, "build","--details", "--out", "film.mp4");
    assert.equal(replay.status, 0, replay.stderr);
    assert.ok(!JSON.parse(replay.stdout).warnings.some((warning: { id: string }) => warning.id === "still-note"), replay.stderr);
    assert.deepEqual([beat, "@saved", "@later"].map(frameAt), [expected, expected, 61]);
  }
});

for (const kind of ["morph", "mask"]) {
  test(`a portrait ${kind} uses the cropped landscape layout and the projected target`, t => {
    const { run, put, pixel } = fixture(t);
    const page = (colour: string) => `<!doctype html><style>
      html,body{margin:0;background:${colour}}
      #card{position:absolute;left:200px;top:66px;width:80px;height:40px;background:magenta}
      @media (orientation:portrait){body,html{background:red}#card{left:10px;top:10px}}
      </style><div id="card"></div>`;
    put("before.html", page("black"));
    put("after.html", kind === "morph" ? page("lime").replace("200px", "280px") : "<body style='background:lime'></body>");
    put("pitch.json", JSON.stringify({
      frame: { width: 180, height: 320, fps: 8 }, reframe: { width: 480, height: 270 }, audio: false,
      scenes: ["before", "after"].map((id, i) => ({
        id, provider: "page", kind: "page", page: id + ".html", beats: [], caption: "", duration: 2,
        effects: { cursor: { hidden: true }, fade: { in: 0, out: 0 } },
        ...(i ? { transition: { kind, element: "#card", duration: 0.75 } } : {}),
      })),
    }));
    const result = run(build, "--pitch", "pitch.json", "--out", "film.mp4");
    assert.equal(result.status, 0, result.stderr);
    // Whole-page overview. The projected centre is (90, 142), far from the portrait CSS position.
    const before = pixel("film.mp4", 90, 142, 1);
    assert.ok(before[0] > 170 && before[2] > 170, before.toString("hex"));
    const at = JSON.parse(result.stdout).transitions[0].at;
    // At mid-morph the card follows an arc below the horizontal line between endpoints.
    const [red, green, blue] = kind === "morph" ? pixel("film.mp4", 108, 150, at + 0.375) : pixel("film.mp4", 90, 142, at);
    assert.ok(kind === "morph" ? red > 170 && blue > 170 : green > 170 && red < 70, JSON.stringify({red, green, blue}));
  });
}

test("a held companion can move a marker inside its box but cannot disappear behind a cover for one frame", t => {
  const { run, put, pixel } = fixture(t);
  put("story.md", `# Amount
lang: en
voice: {"engine":"stub","cps":14}
frame: {"width":480,"height":270,"fps":8}
captions: {"style":"none"}

## decision · page
page: page.html
fade: none
spotFrom: none

@hold condition :: count >= 20
@with amount for 1s
Check the rate.
`);
  const render = (cover: boolean) => {
    put("page.html", `<!doctype html><html data-sc-page><style>
      body,pre{margin:0}section{position:absolute;top:80px;left:40px;width:180px;height:40px}
      i{display:block;width:40px;height:40px;background:black}
      aside{position:absolute;inset:60px 0 0;background:white;pointer-events:none}
    </style><pre data-scene-target="condition">count &gt;= 20</pre>
    <section data-scene-target="amount"><i></i></section><aside></aside>
    <script>window.renderAt=t=>{
      document.querySelector("i").style.marginLeft=t===0.25 ? "140px" : "0";
      document.querySelector("aside").style.opacity=${cover} && t===0.25 ? 1 : 0
    }</script></html>`);
    return run(cli, "build", "--details", "--out", "film.mp4");
  };
  const moving = render(false);
  assert.equal(moving.status, 0, moving.stdout + moving.stderr);
  assert.ok(pixel("film.mp4", 60, 100, 0.125)[0]! < 50);
  assert.ok(pixel("film.mp4", 200, 100, 0.25)[0]! < 50);
  const covered = render(true);
  assert.notEqual(covered.status, 0, covered.stdout);
  assert.match(covered.stdout + covered.stderr, /companion-.*amount/);
});

test("a card on the portrait screen layer can hide a held companion", t => {
  const { run, put } = fixture(t);
  put("page.html", `<!doctype html><html data-sc-page><style>body{margin:0}pre,b{position:absolute;margin:0;font:32px monospace}
    pre{left:30px;top:10px}b{left:220px;top:115px}</style>
    <pre data-scene-target="condition">20</pre><b data-scene-target="amount">60</b></html>`);
  const render = (cover: boolean) => {
    put("pitch.json", JSON.stringify({
      frame: { width: 360, height: 640, fps: 8 }, reframe: { width: 480, height: 270 }, audio: false,
      captions: { style: "none" },
      scenes: [{ id: "pair", provider: "page", kind: "page", page: "page.html", caption: "",
        beats: [{ text: "Check the rate at this threshold.", focus: { target: "condition", hold: true, alsoVisible: ["amount"] } }],
        effects: { cursor: { hidden: true }, fade: { in: 0, out: 0 } },
        ...(cover ? { overlay: { cards: [{ at: 0, position: "center", title: "Current price", body: "The result is underneath." }] } } : {}),
      }],
    }));
    return run(build, "--pitch", "pitch.json", "--summary", "--out", "film.mp4");
  };
  const clean = render(false);
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  const covered = render(true);
  assert.notEqual(covered.status, 0, covered.stdout);
  assert.match(covered.stdout + covered.stderr, /companion-.*amount/);
});
