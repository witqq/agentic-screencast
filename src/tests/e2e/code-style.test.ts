import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { codeStyleFindings } from "../../handover.js";

test("code-fragment and build measure each visible block independently of the beat highlight", async () => {
  const dir = mkdtempSync(join(tmpdir(),"sc-style-"));
  const cli = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
  const options = {cwd:dir, encoding:"utf8" as const,env:{...process.env, AGENTIC_SCREENCAST_HOME:join(dir,"cache")}};
  const run = (...args:string[])=>execFileSync(process.execPath,[cli,...args],options);
  try {
    writeFileSync(join(dir,"literal.ts"),'// class="tk-example"');
    assert.match(run("code-fragment","--file","literal.ts"), /class="tk-example"<\/span>/);
    writeFileSync(join(dir,"source.ts"),"const demo = 3;\nreturn demo;");
    const fragment = run("code-fragment","--file","source.ts","--lines","1-2");
    const page = join(dir,"page.html");
    writeFileSync(page,'<article data-scene-target="sample">'+fragment+'</article>');
    assert.equal(JSON.parse(run("check-code-page","--file",page)).passed,true);
    writeFileSync(join(dir,"story.md"),'# Syntax\nlang: en\nvoice: {"engine":"stub","cps":15}\nframe: {"width":320,"height":180,"fps":12,"scale":1}\n\n## source · page\npage: page.html\nfade: none\n\nRead the return value.\n@hold sample :: return demo\n');
    run("build","--summary","--source","story.md","--out","sample.mp4","--code-style");
    const receipt = JSON.parse(readFileSync(join(dir,"sample.report.json"),"utf8"));
    assert.deepEqual(codeStyleFindings(receipt),[]);
    assert.equal(receipt.beats[0].observation.status,"verified");
    writeFileSync(page,fragment+'<pre><code>return other;</code></pre>');
    const mixed=spawnSync(process.execPath,[cli,"check-code-page","--file",page],options);
    assert.equal(mixed.status,1);
    assert.deepEqual(JSON.parse(mixed.stdout).blocks.map((b:{distinct:boolean})=>b.distinct),[true,false]);
    writeFileSync(page,fragment+'<section style="height:0;overflow:hidden"><pre><code>not visible</code></pre></section>');
    // Only the visible block is measured during capture.
    const {chromium} = await import("playwright");
    const {observePage} = await import("../../frame-observation.js");
    const browser = await chromium.launch();
    try {
      const tab = await browser.newPage();
      await tab.setContent(fragment+'<section style="height:0;overflow:hidden"><pre><code>hidden</code></pre></section>'+
        '<pre style="position:absolute;left:500px;top:10px"><code>outside crop</code></pre>');
      const shot = await tab.evaluate(observePage,{x:0,y:0,width:300,height:180});
      assert.deepEqual(shot.codeStyles.map(b=>b.distinct),[true]);
      await tab.setContent('<pre><code>PLAIN<span class="tk-kw" style="display:inline-block;width:4px;text-indent:100px;overflow:hidden;color:red">const</span></code></pre>');
      const clippedToken = await tab.evaluate(observePage,undefined);
      assert.deepEqual(clippedToken.codeStyles.map(b=>b.distinct),[false]);
      await tab.locator(".tk-kw").evaluate(el=>{el.setAttribute("style","display:inline-block;width:4px;text-indent:20px;overflow:hidden;color:red;border-right:100px solid white");});
      assert.deepEqual((await tab.evaluate(observePage,undefined)).codeStyles.map(b=>b.distinct),[false]);
    } finally { await browser.close(); }
    writeFileSync(page,'<style>*{color:white!important}</style>'+fragment);
    assert.equal(spawnSync(process.execPath,[cli,"check-code-page","--file",page],options).status,1);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
