import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, appendFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("one beat controls a measured HTML focus, and delivery rejects a stale scene", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-beat-focus-"));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
  const options = {cwd:dir, encoding:"utf8" as const, env:{...process.env, AGENTIC_SCREENCAST_HOME:join(dir,"cache")}};
  const run = (...args:string[]) => JSON.parse(execFileSync(process.execPath,[cli,...args],options));
  const source = (lead:number) => "# Focus\nlang: en\nvoice: {\"engine\":\"stub\",\"cps\":14}\nframe: {\"width\":320,\"height\":180,\"fps\":12,\"scale\":1}\n\n## source · page\npage: page.html\nfade: none\nspeechAt: "+lead+"\n\nThis call returns its result.\n@hold owner :: hit?.target\n";
  try {
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">return hit?.target;</pre>');
    const frames:number[] = [];
    for (const lead of [0,1]) {
      writeFileSync(join(dir,"story.md"),source(lead));
      assert.equal(run("build","--summary","--source","story.md","--out","tour.mp4").verified,1);
      const beat = JSON.parse(readFileSync(join(dir,"tour.report.json"),"utf8")).beats[0];
      assert.equal(beat.start,lead);
      frames.push(beat.observation.frames[0]);
      assert.equal(run("delivery","--source","story.md","--out","tour.mp4").verified,1);
    }
    assert.equal(frames[1]! - frames[0]!,12);
    appendFileSync(join(dir,"page.html"),"<footer>Changed</footer>");
    assert.notEqual(spawnSync(process.execPath,[cli,"delivery","--source","story.md","--out","tour.mp4"],options).status,0);
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">hit?.target + hit?.target</pre>');
    const failed = spawnSync(process.execPath,[cli,"build","--summary","--out","tour.mp4"],options);
    assert.notEqual(failed.status,0);
    assert.match(failed.stdout,/expression-ambiguous/);
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">hit?.target</pre><div style="position:fixed;inset:0;background:red;pointer-events:none"></div>');
    const covered = spawnSync(process.execPath,[cli,"build","--summary","--out","tour.mp4"],options);
    assert.notEqual(covered.status,0);
    assert.match(covered.stdout,/focus-not-confirmed-in-export/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
