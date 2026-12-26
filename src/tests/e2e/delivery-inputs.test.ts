import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FFMPEG } from "../../voice/audio.js";
import { recordingPath } from "../../voice/recorded.js";

const cli = fileURLToPath(new URL("../../tests/probe.js", import.meta.url));

function tone(file: string, hz: number) {
  execFileSync(FFMPEG, ["-nostdin", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
    `sine=frequency=${hz}:duration=0.6`, file]);
}

test("delivery checks indirect scene parts, the transition recording and the page selected for this format", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-delivery-inputs-"));
  const options = { cwd: dir, encoding: "utf8" as const, env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } };
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], options);
  try {
    writeFileSync(join(dir, "story.md"), '# Selection\ntitle.ru: Выбор\nlang: en\nvoice: {"engine":"stub"}\nframe: {"width":320,"height":180,"fps":10}\n'
      + 'music: {"file":"music.wav"}\nmusic.ru: {"file":"music-ru.wav"}\n\n'
      + '## first · page\npage: wide.html\npageVertical: phone.html\npageVertical.ru: telefon.html\nduration: 1\n\n'
      + '{{include: parts/index.md}}\n');
    mkdirSync(join(dir, "parts"));
    writeFileSync(join(dir, "parts/index.md"), "{{include: parts/next.md}}\n");
    const next = '## next · page\npage: wide.html\npageVertical: telefon.html\nduration: 1\ntransition: {"kind":"cut","sound":"hit.wav"}\n';
    writeFileSync(join(dir, "parts/next.md"), next);
    const page = (heading: string) => '<!doctype html><meta charset="utf-8">'
      + '<style>body{margin:0;min-height:100vh;background:linear-gradient(90deg,#f4f4f4 75%,#196583 75%)}'
      + 'h1{margin:0;position:absolute;inset:30% auto auto 25%;font:56px sans-serif}</style>'
      + `<h1>${heading}</h1>`;
    writeFileSync(join(dir, "wide.html"), page("Wide"));
    writeFileSync(join(dir, "phone.html"), page("Phone"));
    writeFileSync(join(dir, "telefon.html"), page("Телефон"));
    tone(join(dir, "hit.wav"), 330);
    tone(join(dir, "music.wav"), 330);
    tone(join(dir, "music-ru.wav"), 440);
    const credits="music.wav — fixture, Local test material, CC0\nhit.wav — fixture, Local test material, CC0\n";
    writeFileSync(join(dir,"CREDITS.md"),credits+"music-ru.wav — fixture, Local test material, CC0\n");
    writeFileSync(join(dir, "checklist.md"), "- [x] Story\n");
    const build = run("build","--details", "--out", "demo.mp4");
    assert.equal(build.status, 0, build.stderr);
    const portrait = run("build","--details", "--out", "portrait.mp4", "--format", "vertical", "--lang", "ru");
    assert.equal(portrait.status, 0, portrait.stderr);
    writeFileSync(join(dir, "phone.html"), "<h1>New phone page</h1>");
    const current = run("delivery", "--out", "demo.mp4");
    assert.equal(current.status, 0, current.stderr);
    const localized = run("delivery", "--out", "portrait.mp4");
    assert.equal(localized.status, 0, localized.stderr);
    // Unchanged root, scene IDs and media. Only the nested timing differs.
    writeFileSync(join(dir, "parts/next.md"), next.replace("duration: 1", "duration: 2"));
    const edited = run("delivery", "--out", "demo.mp4");
    assert.equal(edited.status, 1, edited.stderr);
    assert.match(edited.stderr, /Changed scene input: parts\/next\.md/);
    writeFileSync(join(dir, "parts/next.md"), next);
    // Only the editorial check rereads credits. Both modes must still
    // honor any blocking warnings already present in the build report.
    writeFileSync(join(dir,"CREDITS.md"),credits);
    const editorial = run("handover", "--film", "portrait.mp4");
    assert.equal(editorial.status, 1, editorial.stdout + editorial.stderr);
    const result = JSON.parse(editorial.stdout);
    assert.ok(result.checks.find((check: { name: string }) => check.name === "lint").findings
      .some((finding: { id: string; message: string }) => finding.id === "uncredited" && finding.message.includes("music-ru.wav")),
    "lint checks the Russian soundtrack from the receipt");
    const technical = run("handover", "--film", "portrait.mp4", "--technical");
    assert.equal(technical.status, 0, technical.stdout + technical.stderr);
    writeFileSync(join(dir, "telefon.html"), "<h1>Новая страница телефона</h1>");
    const changedPortrait = run("delivery", "--out", "portrait.mp4");
    assert.equal(changedPortrait.status, 1, changedPortrait.stderr);
    assert.match(changedPortrait.stderr, /Changed scene input: telefon\.html/);
    tone(join(dir, "hit.wav"), 660);
    const stale = run("delivery", "--out", "demo.mp4");
    assert.equal(stale.status, 1, stale.stderr);
    assert.match(stale.stderr, /Changed scene input: hit\.wav/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test("a single-scene render and key preview need only that scene's recording", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-partial-recording-"));
  const voice = { engine: "recorded", dir };
  try {
    writeFileSync(join(dir, "story.md"), `# Recording\nlang: en\nvoice: ${JSON.stringify(voice)}\nframe: {"width":320,"height":180,"fps":10}\n\n## ready · page\npage: page.html\n\nFirst beat.\n\n## later · page\npage: page.html\n\nSecond beat.\n`);
    writeFileSync(join(dir, "page.html"), "<h1>Demo</h1>");
    tone(recordingPath("First beat.", voice), 330);
    const plan = spawnSync(process.execPath, [cli, "build","--check", "--only", "ready", "--narration", "spoken"],
      { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } });
    assert.equal(plan.status, 0, plan.stderr);
    assert.deepEqual(JSON.parse(plan.stdout).scenes.map((scene: { id: string }) => scene.id), ["ready"]);
    for (const flags of [["--keys-only"], []]) {
      const result = spawnSync(process.execPath, [cli, "build","--details", "--only", "ready", "--out", "preview.mp4", ...flags],
        { cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "cache") } });
      assert.equal(result.status, 0, result.stderr);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
