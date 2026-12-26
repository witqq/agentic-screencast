import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSource, storyboardPages } from "../../compiler.js";
import { toPitch } from "../../source.js";

test("a top-level heading starts one chapter even when the page repeats the title and the illustration", t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-board-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const film = join(dir, "story.md");
  writeFileSync(film, '# Film\nvoice: {"engine":"stub"}\naudio: false\n\n{{board: book.md#trip}}');
  writeFileSync(join(dir, "sun.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  writeFileSync(join(dir, "book.md"), [
    "<!-- fragment: trip -->", "# [First](private.md)", "![sun](sun.svg)", "Quiet. ".repeat(25),
    "---", "- Wake up.", "## Morning", "Daylight.", "# Second", "## At sea", "[Sails", "<!-- /fragment -->",
  ].join("\n"));
  const source = parseSource(film);
  const pitch = toPitch(source);
  assert.deepEqual(pitch.authoredParts, ["First", "Second"]);
  assert.deepEqual(pitch.scenes.map(s => s.chapter), ["First", undefined, undefined, undefined, "Second"]);
  assert.deepEqual(source.scenes.map(s => s.fields.title), ["First", "First", "First", "Morning", "At sea"]);
  assert.deepEqual(source.scenes.slice(2).map(s => s.fields.body), ["- Wake up.", "Daylight.", "[Sails"]);
  assert.ok(source.scenes.every(s => s.fields.image === "sun.svg" && source.sceneOrigins?.get(s.id) === "book.md#trip"));
});

test("a passage cannot discard an illustration or publish hidden HTML when making pages", () => {
  assert.throws(() => storyboardPages("trip", "![one](1.png)\n![two](2.png)\nHello"), /text after the image/);
  assert.throws(() => storyboardPages("trip", "First\n![one](1.png)\n---\nLast"), /text after the image/);
  assert.throws(() => storyboardPages("trip", "## A ![picture](secret.png)\nFirst"), /own line/);
  assert.throws(() => storyboardPages("trip", "Visible.\n<details>Private.</details>"), /HTML/);
});

test("an emphasized lead starts a separate paragraph even when its last line would fit the following action", () => {
  const words = "Go on. ".repeat(18).trim();
  const pages = storyboardPages("trip", ["Morning.", "**Next stop.** " + words, "Now!", "", "*A rope falls.*"].join("\n"));
  assert.equal(pages.length, 4);
  assert.equal(pages[0].text, "Morning.");
  assert.equal(pages.slice(1, 3).map(p => p.text).join(" "), "Next stop. " + words + " Now!");
  assert.equal(pages[3].text, "A rope falls.");
});
