import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ff } from "../../voice/audio.js";
import { recordingPath } from "../../voice/recorded.js";
import { voiceKey } from "../../voice/index.js";

import type {TestContext} from "node:test";

function fixture(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),"recorded-spotlight-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
  const take=(text:string,duration:number)=>ff(["-f","lavfi","-i","sine=frequency=440:duration="+duration,
    "-ar","48000",recordingPath(text,{dir})]);
  const run=(...flags:string[])=>spawnSync(process.execPath,[cli,"build","story.md",...flags],{
    cwd:dir,env:{...process.env,AGENTIC_SCREENCAST_HOME:join(dir,"home")},encoding:"utf8"
  });
  writeFileSync(join(dir,"page.html"),`<!doctype html><html data-sc-page><style>
body{background:#162338;color:#edf7fa;margin:0;font:500 28px system-ui}
main{display:flex;gap:70px;padding:95px 45px;align-items:center}
#city{background:#c9ffcf;color:#18392b;padding:20px 28px;border-radius:16px}
</style><main><div>Destination</div><div id="city">Marseille</div></main></html>`);
  writeFileSync(join(dir,"story.md"),`# City
lang: en
voice: {"engine":"recorded","dir":"."}
frame: {"width":640,"height":360,"fps":10,"scale":1}
captions: {"style":"subtitle","everywhere":true}

## station · page
page: page.html
zoom: 1
spotFrom: none
fade: none
spotlight: {"target":"#city","at":"b1","until":"b2"}

Go.

Done.
`);
  take("Go.",2);
  take("Done.",1.5);
  return {dir,run,take};
}

test("a forecast cannot veto a spotlight that fits the recorded beat",t=>{
  const {dir,run,take}=fixture(t);
  const estimate=run("--preflight");
  assert.equal(JSON.parse(estimate.stdout).timing,"estimated");
  assert.match(estimate.stdout,/until 0.60s/);
  for(const partial of [false,true]){
    const name=partial?"partial":"whole";
    const built=run("--out",name+".mp4",...(partial?["--only","station"]:[]));
    assert.equal(built.status,0,built.stdout+built.stderr);
    assert.equal(JSON.parse(built.stdout).status,partial?"draft":"ready",built.stdout);
    const report=JSON.parse(readFileSync(join(dir,name+".report.json"),"utf8"));
    assert.equal(report.beats[1].localStart,2);
    assert.deepEqual(report.scenes[0].spotlights,[{at:0,hold:1.2}]);
    assert.doesNotMatch(JSON.stringify(report.warnings),/spotlight-collision/);
  }
  // A cached beat takes precedence over the text estimate even without
  // a source recorder. A missing neighbour still uses the estimate.
  const voice={engine:"stub",name:"timing",cps:15};
  const wav=join(dir,"home","cache",voiceKey("Go.",voice,"")+".wav");
  copyFileSync(recordingPath("Go.",{dir}),wav);
  const cached=run("--voice-json",JSON.stringify(voice),"--out","cached.mp4");
  assert.equal(cached.status,0,cached.stdout+cached.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir,"cached.report.json"),"utf8")).beats[1].localStart,2);
  take("Go.",0.4);
  const short=run("--out","short.mp4");
  assert.notEqual(short.status,0);
  assert.match(short.stdout,/measured audio.*until 0.40s/);
});

function externalCache(dir:string,voice:{engine:string}) {
  writeFileSync(join(dir,"probe.mjs"),`import {appendFileSync} from "node:fs";
    appendFileSync("called",process.argv[2]+"\\n");
    if(process.argv[2]!=="probe")throw Error("no synthesis");
    console.log(JSON.stringify({fingerprint:"known"}));`);
  const cache=join(dir,"home","cache");
  mkdirSync(cache,{recursive:true});
  const save=(text:string)=>{
    const wav=join(cache,voiceKey(text,voice,"known")+".wav");
    copyFileSync(recordingPath(text,{dir}),wav);
    writeFileSync(wav+".json",JSON.stringify({engine:voice.engine}));
  };
  return {cache,save};
}

test("a build checks events and percentage titles against the take identified by the external probe",t=>{
  const {dir,run,take}=fixture(t),voice={engine:"node probe.mjs",cps:15};
  const {save}=externalCache(dir,voice);
  const called=join(dir,"called");
  const titles=[{at:"50%",text:"Hi",hold:2.2},{at:6.5,text:"Bye",hold:2.2}];
  for(const [name,text,at,duration,invalid,reason] of [
    ["offset","Go.","b1.end-1",1,0.6,/show.*scene time/],
    ["titles","Someone said something that will last about four seconds now.","b1.end",6,4,/overlay\.titles/],
  ] as const){
    const flags=["--out",name+".mp4","--details"];
    writeFileSync(join(dir,"story.md"),["# Events","lang: en","tail: 0","voice: "+JSON.stringify(voice),
      'frame: {"width":480,"height":270,"fps":5,"scale":1}',"", "## station · page", "page: page.html",
      "fade: none","zoom: 1","spotFrom: none","events: "+JSON.stringify([{id:"show",at,duration}]),
      ...(name==="titles"?["overlay: "+JSON.stringify({titles})]:[]),"",text].join("\n"));
    take(text,2);
    save(text);
    writeFileSync(called,"");
    assert.equal(run("--check").status,0);
    assert.match(run("--preflight").stdout,reason);
    assert.equal(readFileSync(called,"utf8"),"");
    const keys=run("--keys-only");
    assert.equal(keys.status,0,keys.stdout+keys.stderr);
    const build=run(...flags);
    assert.equal(build.status,0,build.stdout+build.stderr);
    const receipt=JSON.parse(build.stdout);
    for(const scene of [JSON.parse(keys.stdout).keys[0],receipt.scenes[0]]){
      assert.equal(scene.events[0].start,name==="offset"?1:2);
      assert.equal(scene.events[0].end,name==="offset"?2:8);
    }
    if(name==="titles")assert.match(readFileSync(receipt.result.timeline,"utf8"),/0:04\.00 planned \| titles Hi/);
    assert.equal(readFileSync(called,"utf8"),"probe\nprobe\n");
    take(text,invalid);
    save(text);
    for(const args of [["--keys-only"],flags]){
      const bad=run(...args);
      assert.notEqual(bad.status,0,bad.stdout);
      assert.match(bad.stdout,reason);
    }
    assert.equal(readFileSync(called,"utf8"),"probe\n".repeat(4));
  }
});

test("an external probe stays out of forecasts and cached speech resolves the move",t=>{
  const {dir,run}=fixture(t),voice={engine:"node probe.mjs"};
  const {cache,save}=externalCache(dir,voice);
  for(const text of ["Go.","Done."])save(text);
  const flags=["--voice-json",JSON.stringify(voice)];
  assert.match(run("--preflight",...flags).stdout,/until 0.60s/);
  assert.ok(!existsSync(join(dir,"called")));
  const story=join(dir,"story.md"),original=readFileSync(story,"utf8");
  writeFileSync(story,original.replace(/^spotlight: .*$/m,'spotlight: {"target":"#missing","at":0}'));
  assert.match(run("--out","missing.mp4",...flags).stdout,/camera-target-missing/);
  assert.ok(!existsSync(join(dir,"called")));
  ff(["-f","lavfi","-i","color=c=gray:s=640x360:r=10:d=9","-pix_fmt","yuv420p",join(dir,"clip.mp4")]);
  writeFileSync(join(dir,"clip.mp4.marks.json"),JSON.stringify({trimmed:0,clicks:[],marks:{saved:4}}));
  const area=[0.2,0.2,0.3,0.3];
  const slow=JSON.stringify([{area,at:"b2",until:"@saved",slow:0.5},{area,at:6.5}]);
  const stopped=original.split("## station")[0]+"## station · video\nfile: clip.mp4\nspotlight: "+slow+"\n\nGo.\n\nDone.\n";
  writeFileSync(story,stopped);
  for(const selection of [[],["--only","station"]]){
    const name="slowed"+selection.length;
    const built=run("--out",name+".mp4",...flags,...selection);
    assert.equal(built.status,0,built.stdout+built.stderr);
    const report=JSON.parse(readFileSync(join(dir,name+".report.json"),"utf8"));
    assert.equal(report.scenes[0].spotlights[0].hold,2.4);
  }
  const short=join(cache,voiceKey("No.",voice,"known")+".wav");
  ff(["-f","lavfi","-i","sine=frequency=440:duration=0.4","-ar","48000",short]);
  writeFileSync(short+".json",JSON.stringify({engine:voice.engine}));
  writeFileSync(story,stopped.replace("Go.","No."));
  assert.notEqual(run("--out","too-early.mp4",...flags).status,0);
  writeFileSync(story,original);
  for(const partial of [true,false]){
    const name=partial?"external-part":"external";
    const built=run("--out",name+".mp4",...flags,...(partial?["--only","station"]:[]));
    assert.equal(built.status,0,built.stdout+built.stderr);
    const report=JSON.parse(readFileSync(join(dir,name+".report.json"),"utf8"));
    assert.deepEqual(report.scenes[0].spotlights,[{at:0,hold:1.2}]);
  }
  assert.doesNotMatch(readFileSync(join(dir,"called"),"utf8"),/synth/);
  writeFileSync(story,readFileSync(story,"utf8").replace('"at":"b1"','"at":"b2-1"'));
  const offset=run("--out","offset.mp4",...flags);
  assert.equal(offset.status,0,offset.stdout+offset.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,"offset.report.json"),"utf8")).scenes[0].spotlights,[{at:1,hold:0.8}]);
  const mixed=readFileSync(story,"utf8").replace("Go.","Go!");
  const long=join(cache,voiceKey("Go!",voice,"known")+".wav");
  ff(["-f","lavfi","-i","sine=frequency=440:duration=3","-ar","48000",long]);
  writeFileSync(long+".json",JSON.stringify({engine:voice.engine}));
  // A longer first beat can change the sorted order, or which beat
  // owns an implicit hold. The order within each track stays authored.
  for(const cue of [{at:0,until:1.6},{at:0.7,until:2,style:"snappy"},{at:0.7,style:"snappy"}]){
    const at=cue.until?"b2":"b2.end";
    writeFileSync(story,mixed.replace(/^spotlight: .*$/m,"spotlight: "+JSON.stringify({target:"#city",...cue})+
      "\noverlay: "+JSON.stringify({camera:[{target:"main",at,hold:0.8}]})));
    for(const partial of [true,false]){
      const name=(partial?"mixed-part":"mixed")+cue.at+at;
      const built=run("--out",name+".mp4",...flags,...(partial?["--only","station"]:[]));
      assert.equal(built.status,0,built.stdout+built.stderr);
      const report=JSON.parse(readFileSync(join(dir,name+".report.json"),"utf8"));
      assert.equal(report.beats[1].localStart,3);
    }
  }
});

test("speech-anchored camera chaining waits for recordings, fixed overlaps stay invalid",t=>{
  const {dir,run,take}=fixture(t),story=join(dir,"story.md");
  const original=readFileSync(story,"utf8");
  const write=(at:string|number)=>writeFileSync(story,original.replace(/^spotlight: .*$/m,"overlay: "+JSON.stringify({camera:[
    {target:"#city",at:"b1",hold:0.8,keep:true},{target:"main",at,hold:0.8}
  ]})));
  write("b2");
  const built=run("--out","overlay.mp4");
  assert.equal(built.status,0,built.stdout+built.stderr);
  assert.equal(JSON.parse(built.stdout).status,"ready",built.stdout);
  const camera=[0,"b2",4].map((at,i)=>({target:"#city",at,hold:0.8,keep:i<2}));
  writeFileSync(story,original.replace(/^spotlight: .*$/m,"overlay: "+JSON.stringify({camera})));
  const chain=run("--out","chain.mp4");
  assert.equal(chain.status,0,chain.stdout+chain.stderr);
  write(.5);
  assert.notEqual(run("--out","bad.mp4").status,0);
  write("b2");
  take("Go.",0.4);
  assert.match(run("--out","short.mp4").stdout,/0.40s/);
  writeFileSync(story,original.replace(/^spotlight: .*$/m,"overlay: "+JSON.stringify({camera:[
    {target:"#city",at:"b2",hold:0.8,keep:true},{target:"main",at:2.2,hold:0.8}
  ]})));
  for(const flags of [[],["--only","station"]]){
    const fits=run("--out","fixed"+flags.length+".mp4",...flags);
    assert.equal(fits.status,0,fits.stdout+fits.stderr);
  }
  take("Go.",1);
  assert.match(run("--out","late.mp4").stdout,/2\.70s/);
});

test("a mark after a stop uses playback seconds in every camera check",t=>{
  const {dir,run}=fixture(t);
  ff(["-f","lavfi","-i","color=c=gray:s=640x360:r=10:d=9","-pix_fmt","yuv420p",join(dir,"clip.mp4")]);
  const marks=(saved:number)=>writeFileSync(join(dir,"clip.mp4.marks.json"),JSON.stringify({trimmed:0,clicks:[],marks:{saved}}));
  const area=[0.2,0.2,0.3,0.3];
  const spots=[{area,at:0,until:1.8,slow:"stop"},{area,at:3},{area,at:"@saved"}];
  const story="# Trip\nlang: en\naudio: false\nframe: {\"width\":640,\"height\":360,\"fps\":10,\"scale\":1}\n\n"+
    "## station · video\nfile: clip.mp4\nspotlight: "+JSON.stringify(spots)+"\n"+
    'overlay: {"pointer":[{"at":5,"x":0.2,"y":0.2},{"at":"@saved","x":0.3,"y":0.3}]}\n';
  writeFileSync(join(dir,"story.md"),story);
  marks(4.5);
  const predicted=run("--preflight");
  assert.equal(predicted.status,0,predicted.stdout+predicted.stderr);
  for(const flags of [[],["--only","station"]]){
    const name="stop"+flags.length;
    const built=run("--out",name+".mp4",...flags);
    assert.equal(built.status,0,built.stdout+built.stderr);
    const report=JSON.parse(readFileSync(join(dir,name+".report.json"),"utf8"));
    assert.equal(report.scenes[0].spotlights[2].at,5.5);
  }
  marks(3.2);
  assert.notEqual(run("--out","bad.mp4").status,0);
});
