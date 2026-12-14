import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, appendFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("one beat controls a measured HTML focus, and delivery rejects a stale scene", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-beat-focus-"));
  const cli = fileURLToPath(new URL("../../tests/probe.js",import.meta.url));
  const options = {cwd:dir, encoding:"utf8" as const, env:{...process.env, AGENTIC_SCREENCAST_HOME:join(dir,"cache")}};
  const run = (...args:string[]) => JSON.parse(execFileSync(process.execPath,[cli,...args],options));
  const source = (lead:number) => "# Focus\nlang: en\nvoice: {\"engine\":\"stub\",\"cps\":14}\nframe: {\"width\":320,\"height\":180,\"fps\":12,\"scale\":1}\n\n## source · page\npage: page.html\nfade: none\nspeechAt: "+lead+"\n\nThis call returns its result.\n@hold owner :: hit?.target\n";
  try {
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">return hit?.target;</pre>');
    const frames:number[] = [];
    for (const lead of [0,1]) {
      writeFileSync(join(dir,"story.md"),source(lead));
      assert.equal(run("build","--details","--source","story.md","--out","tour.mp4").verified,1);
      const beat = JSON.parse(readFileSync(join(dir,"tour.report.json"),"utf8")).beats[0];
      assert.equal(beat.start,lead);
      frames.push(beat.observation.frames[0]);
      assert.equal(run("delivery","--source","story.md","--out","tour.mp4").verified,1);
    }
    assert.equal(frames[1]! - frames[0]!,12);
    const reportFile = join(dir, "tour.report.json");
    const report = readFileSync(reportFile, "utf8");
    for (const shortEvidence of [[frames[1]], String(frames[1]), [0, 1]]) {
      const current = JSON.parse(report);
      current.beats[0].observation.frames = shortEvidence;
      writeFileSync(reportFile, JSON.stringify(current));
      const delivery = spawnSync(process.execPath, [cli,"delivery","--source","story.md","--out","tour.mp4"], options);
      assert.equal(delivery.status, 1);
      assert.match(delivery.stderr, /Unverified focus/);
    }
    writeFileSync(reportFile, report);
    appendFileSync(join(dir,"page.html"),"<footer>Changed</footer>");
    assert.notEqual(spawnSync(process.execPath,[cli,"delivery","--source","story.md","--out","tour.mp4"],options).status,0);
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">hit?.target + hit?.target</pre>');
    const failed = spawnSync(process.execPath,[cli,"build","--details","--out","tour.mp4"],options);
    assert.notEqual(failed.status,0);
    assert.match(failed.stdout,/expression-ambiguous/);
    writeFileSync(join(dir,"page.html"),'<pre data-scene-target="owner">hit?.target</pre><div style="position:fixed;inset:0;background:red;pointer-events:none"></div>');
    const covered = spawnSync(process.execPath,[cli,"build","--details","--out","tour.mp4"],options);
    assert.notEqual(covered.status,0);
    assert.match(covered.stdout,/focus-not-confirmed-in-export/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("a joint hold needs continuous framing, measured duration and explicit evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-pair-"));
  const cli = fileURLToPath(new URL("../../tests/probe.js",import.meta.url));
  const options = {cwd:dir, encoding:"utf8" as const, env:{...process.env, AGENTIC_SCREENCAST_HOME:join(dir,"cache")}};
  const run = (...args:string[]) => spawnSync(process.execPath,[cli,...args],options);
  const build = () => run("build","--details","--out","film.mp4");
  const story = `# Threshold
lang: en
voice: {"engine":"stub","cps":14}
frame: {"width":480,"height":270,"fps":12,"scale":1}
captions: {"style":"none","srt":true}

## decision · page
page: page.html
fade: none
spotFrom: none

@hold condition :: count >= 20
@with amount for 1s
The rate changes at twenty prints.
`;
  const page = '<html data-sc-page><body><pre data-scene-target="condition">count &gt;= 20</pre>'
    + '<b data-scene-target="amount">60</b>';
  try {
    writeFileSync(join(dir,"page.html"),page);
    writeFileSync(join(dir,"story.md"),story);
    const audience = run("script","--visual","--audience","--scene","decision");
    assert.equal(audience.status,0,audience.stderr);
    const viewer = JSON.parse(audience.stdout).scenes[0].spans[0];
    assert.equal(viewer.speech,undefined);
    assert.deepEqual(viewer.captions,[]);
    assert.match(viewer.externalSubtitle,/twenty/);
    const good = build();
    assert.equal(good.status,0,good.stderr);
    const measured = run("script","--visual","--timing-from","film.mp4");
    assert.equal(measured.status,0,measured.stderr);
    const visual = JSON.parse(measured.stdout);
    assert.equal(visual.timing,"measured");
    assert.deepEqual(visual.scenes[0].spans[0].observation.alsoVisible,["amount"]);
    const file = join(dir,"film.report.json");
    const original = readFileSync(file,"utf8");
    const report = JSON.parse(original);
    const noTrack = {...report};
    delete noTrack.srt;
    delete noTrack.srtSha256;
    writeFileSync(file, JSON.stringify(noTrack));
    assert.match(run("delivery","--out","film.mp4").stderr,/Missing subtitle evidence/);
    delete report.beats[0].observation.alsoVisible;
    writeFileSync(file,JSON.stringify(report));
    assert.match(run("delivery","--out","film.mp4").stderr,/Unverified focus/);
    writeFileSync(file,original);
    writeFileSync(join(dir,"story.md"),story.replace("for 1s","for 12s"));
    assert.match(build().stdout,/hold-too-short/);
    writeFileSync(join(dir,"story.md"),story.replace("@hold","@focus"));
    assert.match(run("scenes").stderr,/@with/);
    writeFileSync(join(dir,"story.md"),story);
    writeFileSync(join(dir,"page.html"),page + '<script>window.renderAt=t=>document.querySelector("b").style.opacity = t>.48 && t<.52 ? 0 : 1</script>');
    const gap = build();
    assert.notEqual(gap.status,0);
    assert.match(gap.stdout+gap.stderr,/companion-out-of-frame: amount/);
    writeFileSync(join(dir,"story.md"),story.replace("fade: none","target: .absent\nfade: none").replace(/@hold.*\n@with.*\n/u,""));
    writeFileSync(join(dir,"page.html"),page);
    assert.match(build().stdout,/camera-target-missing/);
    writeFileSync(join(dir,"page.html"),page + "<script>window.renderAt=()=>{}</script>");
    const dynamic = build();
    assert.match(dynamic.stderr+dynamic.stdout,/camera-target-not-observed/);
    writeFileSync(join(dir,"page.html"),page + '<script>window.renderAt=t=>{if(t>.7)document.querySelector("b").className="absent"}</script>');
    const delayed = build();
    assert.equal(delayed.status,0,delayed.stderr);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
