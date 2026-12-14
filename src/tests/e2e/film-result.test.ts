import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,appendFileSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const entry = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
test("public build owns the result and both readings, review works without rendering or decoding again",t=>{
  const cwd = mkdtempSync(join(tmpdir(),"sc-result-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const env = {...process.env, AGENTIC_SCREENCAST_HOME:join(cwd,"cache")};
  const run = (...args:string[])=>spawnSync(process.execPath,[entry,...args],{cwd,env,encoding:"utf8"});
  const source = join(cwd,"story.md");
  writeFileSync(source,'# Test\nlang: en\n## one · page\npage: first.html\nwrong: true\n\nOne\n## two · page\npage: second.html\nunknown: true\n\nTwo');
  const blocked = run("build","story.md","--out","demo.mp4");
  assert.equal(JSON.parse(blocked.stdout).status,"blocked");
  assert.match(blocked.stdout,/wrong.*unknown/);
  assert.ok(!existsSync(join(cwd,"demo.mp4")));
  writeFileSync(source,'# Test\nlang: en\nframe: {"width":640,"height":360,"fps":10}\nvoice: {"engine":"openai","name":"marin"}\n## Platform\n\nA ticket.');
  const denied = run("build","story.md");
  assert.notEqual(denied.status,0);
  assert.match(JSON.parse(denied.stdout).reason,/--allow-paid/);
  const draft = run("build","story.md","--voice-json",'{"engine":"stub"}',"--out","demo.mp4");
  assert.equal(JSON.parse(draft.stdout).status,"draft",draft.stderr);
  writeFileSync(source,'# Test\nlang: en\naudio: false\nframe: {"width":640,"height":360,"fps":10}\n## Platform\nduration: 2');
  const built = run("build","story.md","--out","demo.mp4");
  assert.equal(built.status,0,built.stderr);
  const result = JSON.parse(built.stdout);
  assert.equal(result.status,"ready");
  assert.ok(!("scenes" in result));
  assert.match(readFileSync(result.timeline,"utf8"),/scene.*Platform/);
  const blind = readFileSync(result.audience,"utf8");
  assert.match(blind,/screen.*Platform/);
  assert.doesNotMatch(blind,/ready|hero|planned|outputMd5/);
  // A repeated review only needs the measured events. Any child process here is a regression.
  const check = spawnSync(process.execPath,["--input-type=module","-e",`
    import child from "node:child_process";
    import {syncBuiltinESMExports} from "node:module";
    child.spawn = () => { throw Error("repeat decode"); };
    syncBuiltinESMExports();
    process.argv.splice(1,0,process.argv[1],"review","demo.mp4","--audience");
    process.argv.pop();
    await import(process.argv[1]);
  `,entry],{cwd,env,encoding:"utf8"});
  assert.equal(check.status,0,check.stderr);
  assert.equal(check.stdout,blind);
  const before = readFileSync(join(cwd,"demo.mp4"));
  assert.equal(run("build","story.md","--out","demo.mp4","--only","Platform").status,2);
  assert.equal(run("build","story.md","--only","Platform").status,0);
  assert.deepEqual(readFileSync(join(cwd,"demo.mp4")),before);
  assert.equal(run("review","demo.mp4").status,0);
  appendFileSync(join(cwd,"demo.mp4"),"changed");
  assert.notEqual(run("review","demo.mp4").status,0);
  assert.equal(run("build","story.md","--only","Platform","--out","clip.mp4").status,0);
  const clip = readFileSync(join(cwd,"clip.mp4"));
  appendFileSync(source,"\n## take · video\nfile: clip.mp4\n\n## Last\nduration: 2\n");
  const conflict = run("build","story.md","--only","Last","--out","clip.mp4");
  assert.equal(conflict.status,2,conflict.stderr);
  assert.match(conflict.stdout,/overwrite a source/);
  assert.deepEqual(readFileSync(join(cwd,"clip.mp4")),clip);
  const marker = "sk-"+"a".repeat(90);
  writeFileSync(source,'# Title\nvoice: {"engine":"stub","cps":60}\ncaptions: {"everywhere":true}\nframe: {"width":640,"height":360,"fps":10}\n## Info\n\n'+marker);
  for (const flags of [["--check"],["--out","label.mp4"]]) {
    const attempt = run("build","story.md",...flags);
    assert.ok(!(attempt.stdout+attempt.stderr).includes(marker));
  }
});
