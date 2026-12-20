import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const cli=fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
const loader=new URL("../realtime-fixture.js",import.meta.url);
const posix={skip:process.platform==="win32"};

function fixture(t:TestContext) {
  const cwd=mkdtempSync(join(tmpdir(),"animatic-voice-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const folder=join(cwd,"sub");
  mkdirSync(folder);
  writeFileSync(join(cwd,".env"),"OPENAI_API_KEY=test-personal-openai\n");
  writeFileSync(join(folder,"slide.html"),"<html data-sc-page><body>Hello</body></html>");
  writeFileSync(join(folder,"film.md"),[
    "# Talk",'frame: {"width":640,"height":360,"fps":10,"scale":1}',"sound: false",
    'voice: {"engine":"openai","name":"marin"}',"","## action · motion.reveal",
    "material:","  source: slide.html","","Как дела?",
  ].join("\n"));
  const calls=()=>existsSync(join(cwd,"requests"))?readFileSync(join(cwd,"requests"),"utf8").trim().split("\n").length/2:0;
  const run=(operation:string,mode:string,legacy:boolean,...flags:string[])=>
    spawnSync(process.execPath,[cli,operation,"sub/film.md","--narration","spoken","--allow-paid",...flags],{
      cwd,encoding:"utf8",env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"en",
        PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH,
        NODE_OPTIONS:"--experimental-loader="+loader.href,TEST_TAKE:mode,AGENTIC_SCREENCAST_VOICE_JOBS:"4",
        ...(legacy?{AGENTIC_SCREENCAST_HOME:join(folder,".agentic-screencast")}:{}),
      }});
  return {run,calls,source:join(folder,"film.md")};
}

test("a single ordinary neighbour still sees the mixed animatic's unresolved charge",posix,t=>{
  const w=fixture(t);
  writeFileSync(w.source,readFileSync(w.source,"utf8").replace("## action",
    "## middle · page\npage: slide.html\n\nNeighbour.\n\n## action"));
  const preview=w.run("animatic","disconnect",true,"--scene","action");
  const token=preview.stderr.match(/middle\/b1: [^|\n]*--retry ([\w-]+)/)?.[1];
  const other=preview.stderr.match(/action\/b1: [^|\n]*--retry ([\w-]+)/)?.[1];
  assert.ok(token,preview.stderr);
  assert.ok(other&&token!==other,preview.stderr);
  const count=w.calls();
  const next=w.run("build","disconnect",false,"--only","middle","--keys-only");
  assert.equal(w.calls(),count);
  assert.ok(next.stderr.includes(token!),next.stderr);
  assert.ok(!next.stderr.includes(other!));
});

test("a malformed animatic retry cannot start a fresh paid request",posix,t=>{
  const w=fixture(t);
  const r=w.run("animatic","disconnect",false,"--retry=unknown");
  assert.notEqual(r.status,0);
  assert.equal(w.calls(),0,r.stderr);
});

for(const legacy of [false,true])for(const lost of [false,true]){
  test("nested spoken animatic and build share "+(legacy?"legacy ":"")+(lost?"uncertain receipt":"audio"),posix,t=>{
    const w=fixture(t);
    const preview=w.run("animatic",lost?"disconnect":"ok",legacy);
    assert.equal(w.calls(),1,preview.stderr);
    if(!lost)assert.equal(preview.status,0,preview.stderr);
    const next=w.run("build","disconnect",false,"--keys-only");
    assert.equal(w.calls(),1,next.stderr);
    if(lost){
      const token=preview.stderr.match(/--retry ([\w-]+)/)?.[1];
      assert.ok(token,preview.stderr);
      assert.ok(next.stderr.includes(token!),next.stderr);
      const retry=w.run("animatic","ok",false,"--retry",token);
      assert.equal(retry.status,0,retry.stderr);
      assert.equal(w.calls(),2);
    } else assert.equal(next.status,0,next.stderr);
  });
}
