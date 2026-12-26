import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { childFailure } from "../support.js";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;

function project(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), "sc-frame-materials-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name: string) => join(dir, name);
  const write = (name: string, body: string) => writeFileSync(file(name), body);
  const read = (name: string) => readFileSync(file(name));
  const run = (command: string, ...args: string[]) => spawnSync(process.execPath, [cli, command, "story.md", ...args], {
    cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: file("cache") },
  });
  const success = (command: string, ...args: string[]) => {
    const result = run(command, ...args);
    assert.equal(result.status, 0, childFailure(result));
    return JSON.parse(result.stdout);
  };
  const preserve = (name: string, ...args: string[]) => {
    const before = read(name);
    const result = run("frames", ...args);
    assert.ok(read(name).equals(before), "changed " + name + " with frames " + args.join(" "));
    assert.equal(result.status, 2, childFailure(result));
    assert.match(result.stderr, /--out/);
  };
  write("story.md", `# Harbour
frame: {"width":640,"height":360,"fps":10}
voice: {"engine":"stub"}
audio: false

{{include: index.md}}`);
  write("index.md", "{{board: book.md#port}}");
  write("book.md", "<!-- fragment: port -->\n![Harbour](port.png)\nA ship.\n<!-- /fragment -->");
  execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "color=red:s=64x36", "-frames:v", "1", file("port.png")]);
  return { file, read, write, run, success, preserve };
}

test("a frame named after a board fragment preserves its namesake illustration in a draft and a measured film", t => {
  const { read, success, preserve } = project(t);
  success("build", "--out", "film.mp4");
  const original = read("port.png");
  const snapshot = (...timing: string[]) => {
    preserve("port.png", "--scene", "port", ...timing);
    const { frames } = success("frames", "--scene", "port", ...timing, "--out", "view.png");
    const png = read("view.png");
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.ok(original.equals(read("port.png")));
    assert.ok(!png.equals(original));
    assert.equal(frames[0].timing, timing.length ? "measured" : "silent");
    return png;
  };
  const draft = snapshot();
  assert.ok(!snapshot("--timing-from", "film.mp4").equals(draft), "the export must replace the draft");
});

test("selected and inactive translations keep their artwork in draft and measured shots", t => {
  const {file,write,read,success,preserve}=project(t);
  execFileSync(ffmpeg,["-v","error","-f","lavfi","-i","color=blue:s=64x36","-frames:v","1",file("base.png")]);
  write("story.md", ['# Local','lang: en','frame: {"width":640,"height":360,"fps":5,"scale":1}',
    'voice: {"engine":"stub"}','audio: false','','## port · slides.passage','body: East','body.ru: Восток',
    'image: base.png','image.ru: port.png','image.fr: future.png','duration: 2'].join("\n"));
  const outputs = [];
  for (const [lang,inactive] of [["en","port.png"],["ru","base.png"]]) {
    const args=["--lang",lang,"--scene","port"];
    const target=lang==="en" ? [] : ["--out",inactive];
    preserve(inactive,...args,...target);
    const film=lang+".mp4";
    success("build","--lang",lang,"--out",film);
    preserve(inactive,...args,...target,"--timing-from",film);
    success("frames",...args,"--out","preview.png");
    outputs.push(read("preview.png"));
  }
  assert.ok(!outputs[0].equals(outputs[1]));
  assert.equal(existsSync(file("future.png")),false);
});

test("a partial preview cannot supply a missing illustration through a directory alias", t => {
  const { file, write, run } = project(t);
  write("index.md", "{{board: book.md#port}}\n## next · slides.shot\nimage: future.png\nduration: 2");
  symlinkSync(file("."), file("alias"), "dir");
  const result = run("frames", "--scene", "port", "--out", "alias/future.png");
  assert.equal(existsSync(file("future.png")), false);
  assert.equal(result.status, 2, childFailure(result));
  assert.match(result.stderr, /--out/);
});

test("a sheet checks every destination before replacing anything, including aliases of omitted and included inputs", t => {
  const { file, read, write, success, preserve } = project(t);
  write("index.md", "## cover · slides.chapter\ntitle: The coast\nbody: Here\nduration: 2\n\n{{board: book.md#port}}");
  symlinkSync(file("book.md"), file("linked.png"));
  linkSync(file("index.md"), file("alias.png"));
  preserve("port.png", "--scene", "cover", "--out", "port.png");
  preserve("book.md", "--scene", "port", "--out", "linked.png");
  preserve("index.md", "--scene", "port", "--out", "alias.png");
  preserve("port.png", "--out", "port.png");
  assert.ok(!existsSync(file("port-frames/cover.png")));
  mkdirSync(file("view-frames"));
  write("view-frames/cover.png", "previous cover");
  linkSync(file("port.png"), file("view-frames/port.png"));
  preserve("port.png", "--out", "view.png");
  assert.equal(read("view-frames/cover.png").toString(), "previous cover");
  success("frames", "--out", "safe.png");
  success("frames", "--except", "port", "--out", "safe.png");
  assert.equal(read("safe-frames/cover.png").subarray(1, 4).toString(), "PNG");
});

test("a page resource is protected even if it was originally a generated strip frame due for removal", t => {
  const { file, write, success, preserve } = project(t);
  const args = ["--strip", "--every", "1"];
  const strip = success("frames", ...args);
  const image = "strip-frames/port-000010.png";
  assert.ok(strip.frames.some((f: { file: string }) => f.file === file(image)));
  write("index.md", "## visit · page\npage: show.html\nduration: 2");
  write("show.html", '<body><img src="' + image + '"></body>');
  preserve(image, "--scene", "visit", "--out", image);
  success("frames", ...args, "--out", "other.png");
  preserve(image, ...args);
});
