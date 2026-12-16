import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
test("a starter writes only the author's scene and leaves local notes intact", t => {
  const cwd = mkdtempSync(join(tmpdir(),"sc-new-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const run = (...args:string[])=>spawnSync(process.execPath,[entry,"new","explainer",...args],{cwd,encoding:"utf8"});
  assert.notEqual(run("--checklist").status,0);
  assert.deepEqual(readdirSync(cwd),[]);
  writeFileSync(join(cwd,"checklist.md"),"author notes");
  const result = run("--title","How the clock works");
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(readdirSync(cwd).sort(),["checklist.md","story.md"]);
  assert.equal(readFileSync(join(cwd,"checklist.md"),"utf8"),"author notes");
  assert.match(readFileSync(join(cwd,"story.md"),"utf8"),/^# How the clock works$/m);
});
