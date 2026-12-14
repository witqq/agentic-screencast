import { parseSource } from "../../source.js";
import { filmMarkdown } from "../../film-markdown.js";
// Мелочи CLI: язык заготовки, язык описаний в schema, высота голоса.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { recordingPath } from "../../voice/recorded.js";

const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static") as string;
const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "tests/probe.js");

test("an original title keeps the chosen frame and exposes the cinematic direction without the sample story", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-title-"));
  const run = (...args: string[]) => execFileSync("node", [ENTRY, ...args], {cwd:dir, encoding:"utf8"});
  run("new", "pitch", "--title", "A < B", "--cinematic", "--format", "vertical");
  assert.match(readFileSync(join(dir, "title.html"), "utf8"), /A &lt; B/u);
  const plan = JSON.parse(run("build","--check"));
  assert.equal(plan.format, "vertical");
  assert.equal(plan.scenes.length, 1);
  assert.equal(plan.scenes[0].directionFrom, "genre");
  const source = join(dir, "story.md");
  const film = parseSource(source).cinematicFilm!;
  film.direction = "editorial";
  film.scenes[0].direction = "technical";
  writeFileSync(source, filmMarkdown(film));
  const scene = JSON.parse(run("build","--check")).scenes[0];
  assert.deepEqual([scene.direction,scene.directionFrom], ["technical","scene"]);
});

test("new --lang writes the film's language into the skeleton", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-new-lang-"));
  const r = spawnSync("node", [ENTRY, "new", "trailer", "--lang", "ru"], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dir, "story.md"), "utf8"), /^lang: ru$/m);
  assert.notEqual(spawnSync("node", [ENTRY, "new", "trailer", "--lang", "Русский", "--out", "b.md"], { cwd: dir, encoding: "utf8" }).status, 0);
});

test("a CLI file error follows the requested run language", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-cli-language-"));
  const run = (args: string[]) => spawnSync("node", [ENTRY, "build","--details", "--source", "missing.md", ...args],
    { cwd: dir, encoding: "utf8", env: { ...process.env, LANG: "en_US.UTF-8", AGENTIC_SCREENCAST_LANG: "en" } });
  const en = run([]), ru = run(["--lang", "ru"]);
  assert.equal(en.status, 2);
  assert.equal(ru.status, 2);
  assert.match(en.stderr, /source missing\.md: file not found/);
  assert.match(ru.stderr, /источник missing\.md: файл не найден/);
});

test("build validates voice settings in the scenario's language", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-build-language-"));
  const story = `# Film\nlang: ru\nvoice: {"engine":"stub","name":"silent","pitch":30}\n\n## one · slides.number\nvalues: 1 :: item\n\nA spoken beat.\n`;
  writeFileSync(join(dir, "story.md"), story);
  const run = () => spawnSync("node", [ENTRY, "build","--details", "--source", "story.md", "--out", "film.mp4"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home"), LANG: "en_US.UTF-8" } });
  const ru = run();
  assert.equal(ru.status, 2);
  assert.match(ru.stderr, /voice\.pitch: укажите полутоны от -12 до 12/);
  writeFileSync(join(dir, "story.md"), story.replace("lang: ru", "lang: en"));
  const en = run();
  assert.equal(en.status, 2);
  assert.match(en.stderr, /voice\.pitch: expected semitones from -12 to 12/);
});

test("new --format vertical gives a phone skeleton: the zone to decide and the phone pace, and it builds on the stub", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-new-vert-"));
  const r = spawnSync("node", [ENTRY, "new", "explainer", "--format", "vertical"], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(join(dir, "story.md"), "utf8");
  assert.match(text, /^format: vertical\nzone: platform$/m);
  assert.match(text, /^voice: \{"engine":"stub","name":"silent","cps":13\}$/m, "13 characters a second, the phone pace of docs/vertical-video.md");
  writeFileSync(join(dir, "story.md"), text.replace("zone: platform", "zone: platform\nframe: {\"fps\":5}"));
  const b = spawnSync("node", [ENTRY, "build","--details", "story.md", "--out", "f.mp4"], { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") } });
  assert.equal(b.status, 0, b.stderr.slice(-500));
  const plain = spawnSync("node", [ENTRY, "new", "explainer", "--out", "h.md"], { cwd: dir, encoding: "utf8" });
  assert.equal(plain.status, 0);
  assert.doesNotMatch(readFileSync(join(dir, "h.md"), "utf8"), /^zone: /m, "a horizontal skeleton has no zone");
});

test("the schema describes every kind in English, like the rest of the help", () => {
  const out = execFileSync("node", [ENTRY, "schema"], { encoding: "utf8" });
  const kinds = [...out.matchAll(/"description":\s*"([^"]*)"/g)].map((m) => m[1]!).filter((d) => /[а-яё]/iu.test(d));
  assert.deepEqual(kinds, [], "no description is written in Russian");
});

test("pitch shifts a beat's voice by semitones and keeps its length", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-pitch-"));
  const recs = join(dir, "recs");
  mkdirSync(recs);
  const line = "A tone reads this beat.";
  execFileSync(ffmpeg, ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=200:duration=1.5", "-ar", "48000", "-ac", "1",
    recordingPath(line, { engine: "recorded", dir: recs })]);
  writeFileSync(join(dir, "p.html"), "<html><body style='margin:0;background:#222'></body></html>");
  const build = (pitch: string): { beat: number; crossings: number } => {
    writeFileSync(join(dir, "story.md"), `# P\nlang: en\nvoice: {"engine":"recorded","dir":"${recs}"${pitch}}\nframe: {"width":160,"height":90,"fps":10,"scale":1}\n\n## one · page\npage: p.html\n\n${line}\n`);
    const r = spawnSync("node", [ENTRY, "build","--details", "--source", "story.md", "--out", "f.mp4"],
      { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") } });
    assert.equal(r.status, 0, r.stderr);
    const rep = JSON.parse(r.stdout) as { beats: Array<{ spoken: number }> };
    const raw = execFileSync(ffmpeg, ["-loglevel", "error", "-ss", "0.3", "-t", "1", "-i", join(dir, "f.mp4"), "-f", "f32le", "-ac", "1", "-ar", "48000", "-"]);
    const s = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    let c = 0;
    for (let i = 1; i < s.length; i++) if ((s[i - 1]! < 0) !== (s[i]! < 0)) c++;
    return { beat: rep.beats[0]!.spoken, crossings: c };
  };
  const plain = build(""), low = build(',"pitch":-12');
  assert.ok(Math.abs(low.beat - plain.beat) < 0.05, `the beat keeps its length (${plain.beat} → ${low.beat})`);
  assert.ok(Math.abs(low.crossings / plain.crossings - 0.5) < 0.08, `an octave down halves the fundamental (${plain.crossings} → ${low.crossings} crossings a second)`);
  writeFileSync(join(dir, "story.md"), readFileSync(join(dir, "story.md"), "utf8").replace('"pitch":-12', '"pitch":30'));
  const bad = spawnSync("node", [ENTRY, "build","--details", "--source", "story.md", "--out", "f.mp4"], { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") } });
  assert.match(bad.stderr, /voice\.pitch: expected semitones from -12 to 12/);
});

test("a silent render preserves film-wide visuals and skips the declared soundtrack", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-silent-mix-"));
  writeFileSync(join(dir, "clock.wav"), "a deliberately invalid soundtrack that must never be mixed");
  writeFileSync(join(dir, "story.md"), [
    "# Silent",
    'music: {"file":"clock.wav","bpm":120}',
    'frame: {"width":320,"height":180,"fps":5,"scale":1}',
    'progress: {"position":"bottom"}',
    "pronounce: unused-dictionary.json",
    "## a · slides.number",
    "values: 1 :: First",
    "",
    "The first state.",
    "~ The first state.",
    "## b · slides.number",
    "values: 2 :: Second",
    "transition: cut",
    "",
    "The second state.",
    "~ The second state.",
  ].join("\n"));
  const run = spawnSync(process.execPath, [ENTRY, "build","--details", "story.md", "--narration", "silent", "--out", "silent.mp4"],
    { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") } });
  assert.equal(run.status, 0, run.stderr);
  const receipt = JSON.parse(run.stdout);
  assert.equal(receipt.narration, "silent");
  assert.equal(receipt.audit.measured.audioStreams, 0);
  assert.deepEqual(receipt.audit.issues, []);
  assert.equal(receipt.scenes.length, 2);
});
