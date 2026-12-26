import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generate } from "../../generate.js";
import { recordingPicture } from "../../record.js";
import { renderScene } from "../../render.js";
import { parseSource, type Pitch } from "../../source.js";
import { rawOf } from "../support.js";

test("the recording picture shows a delivered object from the script even when another scene lacks its WAV", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-record-picture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const page = readFileSync("example/staging/route.html", "utf8");
  writeFileSync(join(dir, "route.html"), page.replace("<output ", '<output data-at="@dispatch" '));
  const source = join(dir, "story.md");
  writeFileSync(source, [
    "# Delivery", "lang: en", 'voice: {"engine":"recorded"}',
    'frame: {"width":960,"height":540,"fps":24}', 'data: {"parcel":"R9","receiver":0.77}',
    "", "## later · page", "page: route.html", "duration: 2",
    'events: [{"id":"wait","at":0,"file":"missing.wav"}]',
    "", "## route · page", "page: route.html", "speechAt: 10",
    'events: [{"id":"flight","at":"@dispatch.end","duration":1.6},{"id":"receipt","at":"@flight.end","duration":0.6}]',
    "", "@moment dispatch", "Go.",
  ].join("\n"));
  const recording = { recording: true };
  const { pitchFile, skipped } = generate(parseSource(source, recording), recording);
  assert.deepEqual(skipped, [{ id: "later", kind: "file", file: "missing.wav" }]);
  const pitch: Pitch = JSON.parse(readFileSync(pitchFile, "utf8"));
  const { scene, options } = recordingPicture(pitch, 0, dir, { engine: "recorded", dir }, dir);
  const { shots, text } = await renderScene(scene, { ...options, readText: options.at });
  assert.match(text!, /R9 R9 · Delivered/);
  // The yellow parcel must be at the receiving station, not left behind next to Dispatch.
  const rgb = rawOf(shots[0].buf);
  const width = options.width * options.scale;
  const parcel: number[] = [];
  for (let i = 0; i < rgb.length; i += 3) {
    if (rgb[i] === 255 && rgb[i + 1] === 205 && rgb[i + 2] === 102) parcel.push((i / 3) % width);
  }
  assert.ok(parcel.length > 0 && parcel.every(x => x > width / 2 && x < width * .77));
});

test("the recording prompt gives a generated slide time to finish before a short line has been recorded", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-record-slide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = join(dir, "story.md");
  writeFileSync(source, [
    "# Intro", "lang: en", 'voice: {"engine":"recorded"}',
    "", "## welcome · slides.chapter", "title: Hello", "body: All set", "", "Go.",
  ].join("\n"));
  const { pitchFile } = generate(parseSource(source, { recording: true }), { recording: true });
  const pitch: Pitch = JSON.parse(readFileSync(pitchFile, "utf8"));
  const { scene, options } = recordingPicture(pitch, 0, dir, { engine: "recorded", dir }, dir);
  const { text } = await renderScene(scene, { ...options, readText: options.at });
  assert.match(text!.replace(/\s+/g, ""), /HelloAllset/i);
});
