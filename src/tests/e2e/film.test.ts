// Слои всего ролика и файл субтитров — проверка по готовому MP4.
//
// Полоса глав и ведущий в круге рисуются поверх склейки одним проходом;
// субтитры отсчитываются от начала ролика по измеренным тактам. Всё это
// проверяется на собранном файле: число в отчёте сборки не доказывает, что
// слой лёг в кадр.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { THEMES } from "../../theme.js";
import { parseSource, visualScript } from "../../compiler.js";

const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static") as string;
const here = dirname(fileURLToPath(import.meta.url));
const ENTRY = resolve(here, "..", "..", "tests/probe.js");
const W = 640, H = 360;

/** Кадр ролика в момент t как сырые RGB. */
function frame(file: string, t: number): Buffer {
  return execFileSync(ffmpeg, ["-loglevel", "error", "-ss", String(t), "-i", file, "-frames:v", "1",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 32 * 1024 * 1024 });
}
const px = (f: Buffer, x: number, y: number): [number, number, number] => {
  const i = (y * W + x) * 3;
  return [f[i]!, f[i + 1]!, f[i + 2]!];
};
/** Средняя разница двух прямоугольников кадров. */
function diff(a: Buffer, b: Buffer, x: number, y: number, w: number, h: number): number {
  let sum = 0;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const p = px(a, xx, yy), q = px(b, xx, yy);
    sum += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
  }
  return sum / (w * h * 3);
}

test("join review covers both halves of a leak even when the new line ends early", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-join-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath,[resolve(here, "..", "..", "agentic-screencast.js"),...args],
    {cwd:dir,encoding:"utf8",env:{...process.env, AGENTIC_SCREENCAST_HOME:join(dir,"cache")}}));
  writeFileSync(join(dir,"page.html"),"<body>Ready</body>");
  writeFileSync(join(dir,"story.md"),`# Turn
lang: en
voice: {"engine":"stub","cps":15}
frame: {"width":320,"height":180,"fps":10,"scale":1}

## before · page
page: page.html
duration: 3

## after · page
page: page.html
transition: leak 2
duration: 3

Go.
`);
  const built = run("build","story.md","--out","join.mp4");
  assert.match(readFileSync(built.timeline,"utf8"), /reading \| before · 2 s outside transitions · no scheduled beats/);
  assert.doesNotMatch(readFileSync(built.audience,"utf8"), /reading \||beat gap|outside window|scheduled beat/);
  const file = join(dir,"join.report.json");
  const receipt = JSON.parse(readFileSync(file,"utf8"));
  const path = join(dir,"story.md");
  const result = await visualScript(path,parseSource(path),{around:"before",film:join(dir,"join.mp4")});
  assert.equal(result.timing,"measured");
  assert.deepEqual(result.scenes[0].reading,{status:"known",start:0,end:2,gaps:[{start:0,end:2}],clipped:[]});
  const outgoing = result.scenes[1].reading;
  assert.ok(outgoing?.status === "known");
  assert.deepEqual(outgoing.clipped,["b1"]);
  assert.deepEqual(result.joins![0].transition,{kind:"leak",seconds:2,filmStart:2});
  assert.deepEqual(result.joins![0].review,{start:0,nextSceneStart:3,end:4});
  const local = run("review", "--film", "join.mp4", "--around", "before", "--json");
  assert.deepEqual(local.entries.find((e: { channel: string }) => e.channel === "edit"),
    { at: 2, until: 4, channel: "edit", text: "leak" });
  const selected = run("review","join.mp4","--scene","after","--json").entries;
  const reading = selected.find((e: { channel: string }) => e.channel === "reading");
  assert.equal(reading.at,4);
  assert.equal(reading.until,6);
  assert.match(reading.text,/outside window: b1/);
  assert.ok(selected.some((e: {channel:string;at:number;until:number}) => e.channel === "beat gap" && e.at === 4 && e.until === 6));
  assert.doesNotMatch(JSON.stringify(run("review","join.mp4","--audience","--json")), /reading"|beat gap|outside window|scheduled beat/);
  receipt.transitions[0].at = 100;
  writeFileSync(file,JSON.stringify(receipt));
  assert.throws(()=>run("review","join.mp4","--json"),/report changed/);
});

test("a film carries SRT subtitles, a chapter progress bar and a presenter circle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-film-"));
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=10:duration=4", join(dir, "me.mp4")]);
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=80x80:rate=10:duration=1", join(dir, "spin.gif")]);
  writeFileSync(join(dir, "story.md"), `# Film layers
lang: en
voice: {"engine":"stub","name":"silent","cps":20}
frame: {"width":${W},"height":${H},"fps":10,"scale":1}
theme: midnight
captions: {"style":"subtitle","srt":true}
progress: {"position":"bottom"}
pip: {"file":"me.mp4","corner":"bottom-right","size":0.2}

## one · slides.chapter
kicker: FIRST PART
title: The first part of the film
body: A short chapter with narration.

The first beat of the first chapter is spoken here.

A second beat follows and has its own start.

## two · slides.chapter
kicker: SECOND PART
title: The second part of the film
body: The label in the corner changes here.
overlay: {"stickers":[{"at":0.3,"image":"spin.gif","point":[0.4,0.4],"size":160,"hold":3}]}

The second chapter begins with this sentence.
`);
  const home = join(dir, ".home");
  const r = spawnSync("node", [ENTRY, "build","--details", "--source", "story.md", "--out", "film.mp4"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout) as { duration: number; srt: string; chapters: Array<{ name: string; start: number; end: number }>;
    beats: Array<{ start: number }> };
  // A review starts at the last outgoing beat, not at the start of the chapter.
  const context = JSON.parse(execFileSync(process.execPath, [ENTRY,"script","--visual","--around","two",
    "--timing-from","film.mp4"], {cwd:dir, encoding:"utf8"}));
  const review = context.joins[0].review;
  assert.equal(context.timing,"measured");
  assert.ok(Math.abs(review.start - report.beats[1]!.start) < 0.002);
  assert.equal(review.nextSceneStart,report.chapters[1]!.start);
  assert.ok(review.end > review.nextSceneStart && review.end < report.duration);

  // Кадр без слоёв ролика — тот же сценарий без полосы хода и ведущего (сегменты сцен берутся из кэша):
  // рабочий файл склейки сборка удаляет при выходе.
  writeFileSync(join(dir, "raw.md"), readFileSync(join(dir, "story.md"), "utf8").replace(/^progress: .*\n/mu, "").replace(/^pip: .*\n/mu, ""));
  const plain = spawnSync("node", [ENTRY, "build","--details", "--source", "raw.md", "--out", "raw.mp4"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: home } });
  assert.equal(plain.status, 0, plain.stderr);
  const film = join(dir, "film.mp4"), raw = join(dir, "raw.mp4");

  // Субтитры: каждый такт начинается ровно там, где его поставил звук.
  const cues = [...readFileSync(report.srt, "utf8").matchAll(/(\d\d):(\d\d):(\d\d),(\d\d\d) -->/g)]
    .map((m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000);
  assert.equal(report.beats.length, 3);
  for (const b of report.beats) assert.ok(cues.some((c) => Math.abs(c - b.start) < 0.002), `a cue starts at beat ${b.start}`);

  // Полоса хода: доля закрашенной ширины совпадает с долей прошедшего времени.
  const barRow = H - 2;
  const lit = (f: Buffer): number => {
    let n = 0;
    for (let x = 0; x < W; x++) { const [rr, , bb] = px(f, x, barRow); if (bb > 180 && rr > 80 && rr < 170) n++; }
    return n / W;
  };
  for (const share of [0.25, 0.7]) {
    const t = report.duration * share;
    assert.ok(Math.abs(lit(frame(film, t)) - share) < 0.05, `bar at ${share} of the film is ${lit(frame(film, t)).toFixed(3)} wide`);
  }

  // Название главы меняется на границе глав: слева внизу стоит своя картинка.
  assert.deepEqual(report.chapters.map((c) => c.name), ["FIRST PART", "SECOND PART"]);
  const c1 = report.chapters[0]!, c2 = report.chapters[1]!;
  // Рамка — там, где стоит плашка: отступ 1,8 % ширины слева, над полосой хода. Средняя разница по
  // широкой рамке тонула в фоне вокруг мелкой (6 точек при ширине кадра 640) надписи.
  const labelBox = [Math.round(W * 0.018) - 2, H - 30, 70, 18] as const;
  const inFirst = frame(film, c1.start + 1), inSecond = frame(film, c2.start + 1);
  const rawFirst = frame(raw, c1.start + 1);
  assert.ok(diff(inFirst, rawFirst, ...labelBox) > 8, "the first chapter's label is drawn over the film");
  assert.ok(diff(inFirst, inSecond, ...labelBox) > 8, "the label differs between chapters");

  // Ведущий в круге: внутри круга картинка клипа меняется, угол квадрата прозрачен.
  const D = Math.round(0.2 * W / 2) * 2, m = Math.round(W * 0.03);
  const x0 = W - D - m, y0 = H - D - m;
  const a = frame(film, 1.0), b = frame(film, 2.0);
  assert.ok(diff(a, b, x0 + D / 4, y0 + D / 4, D / 2, D / 2) > 4, "the circle shows the moving clip");
  assert.ok(diff(a, frame(raw, 1.0), x0 + 1, y0 + 1, 4, 4) < 6, "the square's corner stays transparent");
  // Кайма круга — в цвет акцента темы, а не белая.
  const acc = THEMES.midnight["--acc"]!.replace("#", "");
  const want = [0, 2, 4].map((k) => Number.parseInt(acc.slice(k, k + 2), 16));
  const edge = px(a, x0 + D / 2, y0 + 1);
  const dist = (p: number[], q: number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  assert.ok(dist(edge, want) < dist(edge, [255, 255, 255]), `the ring takes the accent ${acc}, got ${edge.join(",")}`);

  // Стикер из GIF собирается — это путь, который руководство предлагает для анимаций.
  const s1 = frame(film, c2.start + 1.0), s2 = frame(film, c2.start + 1.25);
  assert.ok(diff(s1, s2, Math.round(0.4 * W) - 30, Math.round(0.4 * H) - 30, 60, 60) > 5, "the GIF sticker animates");
});

test("captions none keeps speech out of page and clip frames while delivering the timed SRT", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sc-captions-off-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, ".home");
  const caption = "Read the value in the editor.";
  const options = { cwd: dir, encoding: "utf8" as const, env: { ...process.env, AGENTIC_SCREENCAST_HOME: home } };
  const page = '<body style="margin:0;background:#202020"><div style="width:640px;height:30px;background:#48b070"></div></body>';
  writeFileSync(join(dir, "page.html"), page);
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "color=#202020:size=640x360:rate=10:duration=3",
    "-vf", "drawbox=x=0:y=0:w=640:h=30:color=0x48b070:t=fill", join(dir, "clip.mp4")]);

  const build = (style: "none" | "subtitle") => {
    const source = `${style}.md`, output = `${style}.mp4`;
    writeFileSync(join(dir, source), `# Captions
lang: en
voice: {"engine":"stub","cps":20}
frame: {"width":640,"height":360,"fps":10}
captions: {"style":"${style}","everywhere":true,"srt":true}

## material-page · page
page: page.html
fade: none

${caption}

## material-clip · video
file: clip.mp4
fade: none

${caption}
`);
    const plan = JSON.parse(execFileSync(process.execPath, [ENTRY, "build","--check", "--source", source], options));
    assert.deepEqual(plan.captions, { style, everywhere: true, srt: true });
    const report = JSON.parse(execFileSync(process.execPath, [ENTRY, "build","--details", "--source", source, "--out", output], options));
    const srt = readFileSync(report.srt, "utf8");
    assert.equal(srt.match(/Read the value in the editor\./g)?.length, 2);
    assert.equal(report.srtSha256, createHash("sha256").update(srt).digest("hex"));
    return report.beats.map((beat: { start: number }) => frame(join(dir, output), beat.start + 0.6)) as Buffer[];
  };
  const hidden = build("none");
  const shown = build("subtitle");
  assert.equal(hidden.length, 2);
  assert.equal(shown.length, 2);
  for (let i = 0; i < hidden.length; i++) {
    assert.ok(diff(hidden[i]!, shown[i]!, 70, 260, 500, 94) > 2, "visible captions change the lower frame");
    assert.deepEqual(px(hidden[i]!, 320, 220), px(hidden[i]!, 320, 300), "the lower frame retains the source colour");
    assert.ok(px(hidden[i]!, 320, 15)[1] > 120, "authored material stays visible");
  }
});
