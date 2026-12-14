import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { kindBrief, allKinds } from "../../schema.js";
import { COMMON, FILM_FIELDS } from "../../source.js";

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENTRY = resolve(DIST, "agentic-screencast.js");

test("usage and offline reference cover the authoring surface",()=>{
  const text = execFileSync(process.execPath,[ENTRY,"--help"],{encoding:"utf8"});
  assert.match(text,/build story.md/);
  const fields = readFileSync(resolve(DIST,"../docs/atlas.md"),"utf8");
  for (const name of new Set([...COMMON,...FILM_FIELDS,...allKinds().flatMap(k=>k.spec.fields)]))
    assert.ok(fields.includes("\x60"+name+"\x60"),"Missing authoring field "+name);
});

test("the schema gives every field of every kind and of the header a description, not only its name", () => {
  const film = kindBrief("film");
  const kinds = allKinds().map((k) => (k.kind === k.provider ? k.provider : `${k.provider}.${k.kind}`));
  const bare: string[] = [];
  for (const out of [film, ...kinds.map((k) => kindBrief(k))]) {
    for (const m of out.matchAll(/^ {2}([A-Za-z.]+): ?(.*)$/gmu)) if (!m[2]!.trim()) bare.push(m[1]!);
  }
  assert.deepEqual([...new Set(bare)], [], "a field printed by schema without a description");
});
