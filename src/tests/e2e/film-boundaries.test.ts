import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,rmSync,mkdtempSync,writeFileSync,readFileSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import { feedback } from "../../film-result.js";
import { finding } from "../../rules.js";

test("an exception only applies to the selected occurrence in this revision",()=>{
 const a = {scene:"one",...finding("still-in-fade","First")};
 const b = {...a,message:"Second"};
 const [token] = feedback([a,b],[],"first").exceptions;
 assert.deepEqual(feedback([a,b],[token!],"first").open,[b]);
 assert.deepEqual(feedback([a,b],[token!],"second").open,[a,b]);
});

test("bad inputs never send speech and a late failure preserves the prior export and usable recordings",t=>{
 const cwd = mkdtempSync(join(tmpdir(),"sc-transaction-"));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const file = (name:string)=>join(cwd,name);
 const cli = fileURLToPath(new URL("../../agentic-screencast.js",import.meta.url));
 const loader = new URL("../realtime-fixture.js",import.meta.url);
 writeFileSync(file(".env"),"OPENAI_API_KEY=test-personal-openai\n");
 const build = (s:string,out="film.mp4",extra:string[]=[],jobs="1")=>{
   writeFileSync(file("story.md"),s);
   return spawnSync(process.execPath,[cli,"build","story.md","--out",out,"--allow-paid",...extra],{cwd,encoding:"utf8",
     env:{AGENTIC_SCREENCAST_JOBS:jobs,PATH:process.env.PATH,HOME:process.env.HOME,PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH,LANG:"en",TEST_TAKE:"echo",NODE_OPTIONS:"--experimental-loader="+loader.href}});
 };
 const head='# Trip\nlang: en\nframe: {"width":640,"height":360,"fps":10}\n';
 const voice='voice: {"engine":"openai","name":"marin","model":"gpt-realtime-2.1-mini"}\n';
 const page='## trip · page\npage: route.html\n';
 writeFileSync(file("route.html"),'<html data-sc-page><p data-scene-target="city">Hello</p></html>');
 for (const field of ["flash: m2","mustRead: #absent"]) {
   const r=build(head+voice+page+field+"\n\nOne.");
   assert.equal(JSON.parse(r.stdout).status,"blocked");
   assert.match(r.stdout,field.startsWith("flash") ? /m2/ : /mustRead/);
 }
 const secret=build(head+voice+page+"\n@focus absent :: PRIVATE_SENTENCE\nOne.");
 assert.match(secret.stdout,/target-missing/);
 assert.doesNotMatch(secret.stdout+secret.stderr,/PRIVATE_SENTENCE/);
 const missing=build(head+voice+"## a · page\npage: a.html\n\nOne.\n## b · page\npage: b.html\n\nTwo.");
 assert.match(missing.stdout,/a.html.*b.html/);
 writeFileSync(file("route.html"),'<html data-sc-page><p data-at="@missing">Hello</p></html>');
 assert.match(build(head+voice+page+"\nOne.").stdout,/missing/i);
 const directed = (focus:string) => '<html data-sc-page><p data-sc-object="city">Hello</p><script>' +
   'window.renderAt=(t,clock)=>clock.direct(t,[{id:"start",at:0,state:0},{id:"go",at:2,state:1,focus:"'+focus+'"}])</script></html>';
 const story=head+voice+page+"zoom: 1\nspotFrom: none\n\nThe second step highlights the city name after two seconds.";
 writeFileSync(file("route.html"),directed("missing"));
 assert.match(build(story).stdout,/missing or ambiguous object missing/);
 const cameraStory=head+voice+page+'zoom: 1\nspotFrom: none\nfade: none\nduration: 4\n'+
   'spotlight: {"target":"#city","at":0.2,"until":3,"move":0.6,"scale":1.4}\n\nOne.';
 writeFileSync(file("route.html"),'<html data-sc-page><p id="city" data-sc-object="city" style="position:absolute;left:45%;top:40%">City</p>'+
   '<script>window.renderAt=(t,clock)=>clock.direct(t,[{id:"city",state:0,at:0,still:["city"]}])</script></html>');
 assert.match(build(cameraStory).stdout,/unexpected motion city/);
 assert.match(spawnSync(process.execPath,[cli,"build","story.md","--preflight"],{cwd,encoding:"utf8"}).stdout,/unexpected motion city/);
 const pointer='overlay: {"pointer":[{"at":0.8,"x":0.2,"y":0.2},{"at":"b2","x":0.3,"y":0.3}]}';
 const simultaneous=cameraStory.replace("\n\nOne.","\n"+pointer+"\n\nOne.\n\nTwo.");
 const movingStill=build(simultaneous);
 assert.match(movingStill.stdout,/unexpected motion city/);
 assert.ok(!existsSync(file("requests")));
 writeFileSync(file("story.md"),cameraStory);
 writeFileSync(file("route.html"),readFileSync(file("route.html"),"utf8").replace("still:[","keep:["));
 const moving=spawnSync(process.execPath,[cli,"build","story.md","--preflight"],{cwd,encoding:"utf8"});
 assert.equal(moving.status,0,moving.stdout);
 const chain=[0,"b2",2.3].map((at,i)=>({target:"#city",at,hold:0.8,keep:i<2}));
 for(const flags of [[],["--only","trip"]]){
   const sequence=cameraStory.split("spotlight:")[0]+"overlay: "+JSON.stringify({camera:chain})+"\n\nOne.\n\nTwo.";
   const cramped=build(sequence,"short.mp4",flags);
   assert.notEqual(cramped.status,0,cramped.stdout);
   assert.ok(!existsSync(file("requests")),cramped.stdout);
 }
 for(const [at,until] of [["b2","b1"],["100%","b2"],["b1","0%"]]){
   const reversed=cameraStory.split("spotlight:")[0]+"spotlight: "+JSON.stringify({target:"#city",at,until})+"\n\nOne.\n\nTwo.";
   const backwards=build(reversed);
   assert.notEqual(backwards.status,0,backwards.stdout);
   assert.ok(!existsSync(file("requests")),backwards.stdout);
 }
 const fixedOverlap=cameraStory.split("spotlight:")[0]+'spotlight: {"target":"#city","at":"b1","until":"b2"}\n'+
   'overlay: {"camera":[{"target":"p","at":0.2,"hold":0.8}]}\n\nOne.\n\nTwo.';
 for(const story of [fixedOverlap,fixedOverlap.replace('"at":0.2','"at":"b2+0.5"')]){
   const early=build(story);
   assert.notEqual(early.status,0,early.stdout);
   assert.ok(!existsSync(file("requests")),early.stdout);
 }
 const replay=(source:string)=>'<html data-sc-page><script>window.renderAt=(t,clock)=>clock.direct(t,'+
   '[{id:"take",state:0,at:0}],()=>clock.take('+source+',{anchor:"click",at:0,duration:2,'+
   'log:{marks:{click:0},size:{width:100,height:100}}},{x:0,y:0,width:100,height:100}))</script></html>';
 writeFileSync(file("route.html"),replay("t"));
 assert.match(build(cameraStory.split("spotlight:")[0]+"\nOne.").stdout,/outside recorded interval/);
 assert.ok(!existsSync(file("requests")));
 writeFileSync(file("route.html"),"<html><p>Hello</p></html>");
 const ok=build(head+"audio: false\n"+page+"duration: 2");
 assert.equal(ok.status,0,ok.stderr);
 const original=readFileSync(file("film.mp4")),report=readFileSync(file("film.report.json"));
 const video="## clip · video\nfile: film.mp4\n";
 writeFileSync(file("film.mp4.marks.json"),JSON.stringify({trimmed:0,clicks:[],marks:{late:1.6,early:1.1}}));
 const inverted=video+'spotlight: {"area":[0.1,0.1,0.3,0.3],"at":0,"slow":"stop"}\n'+
   'overlay: {"pointer":[{"at":"@late","x":0.2,"y":0.2},{"at":"@early","x":0.3,"y":0.3}]}\n\nWait.';
 for(const source of [inverted,inverted.replace('"@early"',"1.1")]){
   for(const selection of [[],["--only","clip"]]){
     const backwards=build(head+voice+source,"inverted.mp4",selection);
     assert.notEqual(backwards.status,0,backwards.stdout);
     assert.ok(!existsSync(file("requests")),backwards.stdout);
   }
 }
 const incoming=(kind:string)=>'transition: '+JSON.stringify({kind,element:"#card",duration:0.5})+"\n\nTwo.";
 for(const kind of ["morph","zoom","mask"]) {
   const r=build(head+voice+video+"\nOne.\n\n"+page+incoming(kind),"effects.mp4");
   assert.equal(JSON.parse(r.stdout).status,"blocked");
   assert.match(r.stdout,new RegExp("trip.*clip.*"+kind));
 }
 assert.match(build(head+voice+page+"\nOne.\n\n"+video+incoming("morph"),"effects.mp4").stdout,/clip.*trip.*morph/);
 assert.match(build(head+voice+video+'overlay: {"loupe":[{"at":0.2,"target":"#card"}]}\n\nOne.',"effects.mp4").stdout,/clip.*loupe/);
 const empty=build(head+voice+video+'freezeAt:\noverlay: {"loupe":[{"at":0.2,"target":"#card"}]}\n\nOne.',"effects.mp4");
 assert.equal(JSON.parse(empty.stdout).status,"blocked");
 assert.match(empty.stdout,/freezeAt.*clip/);
 assert.ok(!existsSync(file("requests")));
 const accepted=build(head+'audio: false\n'+video+'duration: 2\n\n'+page+'duration: 2\ntransition: {"kind":"zoom","at":[0.5,0.5],"duration":0.4}',"effects.mp4");
 assert.equal(accepted.status,0,accepted.stderr);
 const frozen=build(head+"audio: false\n"+video+"freezeAt: 0\nduration: 1","held.mp4");
 assert.equal(frozen.status,0,frozen.stderr);
 const same=build(head+voice+"## clip · video\nfile: film.mp4\n\nOne.");
 assert.equal(same.status,2);
 for (const [source,flags,jobs,reason] of [
   ["## clip · video\nfile: missing.mp4\n\nOne.",["--only","clip"],"1",/missing.mp4/],
   ["## clip · video\nfile: film.mp4\nfreezeAt: 9\n\nOne.",[],"1",/freeze/i],
   ['## clip · video\nfile: film.mp4\nfreezeAt: 9\nspotlight: {"area":[0.1,0.1,0.3,0.3],"at":0.2}\n\nOne.',[],"1",/freezeAt/],
   [page+"\nOne.",[],"0",/AGENTIC_SCREENCAST_JOBS/],
 ] as const) {
   const result=build(head+voice+source,"check.mp4",[...flags],jobs);
   assert.equal(JSON.parse(result.stdout).status,"blocked");
   assert.match(result.stdout,reason);
 }
 assert.ok(!existsSync(file("requests")));
 mkdirSync(file("other.stills"));writeFileSync(file("other.stills/user"),"own");
 assert.equal(build(head+voice+page+"\nOne.","other.mp4").status,2);
 assert.equal(readFileSync(file("other.stills/user"),"utf8"),"own");
 for(const cue of [{target:"#city",at:0.2},{area:[0.1,0.1,0.3,0.3],at:0.2,until:0.4}]){
   for(const flags of [[],["--only","clip"]]){
     const bad=build(head+voice+video+"spotlight: "+JSON.stringify(cue)+"\n\nWait.","camera.mp4",flags);
     assert.notEqual(bad.status,0,bad.stdout);
     assert.ok(!existsSync(file("requests")),bad.stdout);
   }
 }
 // A forecast conflict on the first short phrase must not hide an
 // impossible handoff or a rectangle extending past the video edge.
 const first={area:[0.1,0.1,0.3,0.3],at:"b1",until:"b2"};
 for(const [prefix,at,until] of [["",1.5,3.2],["",1.5,undefined],["from: 4\n",0.1,3.2],["freezeAt: 9\n",0.1,3.2]] as const){
   const slow={area:first.area,at,until,slow:"stop"};
   for(const flags of [[],["--only","clip"]]){
     const bad=build(head+voice+video+prefix+"spotlight: "+JSON.stringify(slow)+"\n\nWait.","slow.mp4",flags);
     assert.notEqual(bad.status,0,bad.stdout);
     assert.ok(!existsSync(file("requests")),bad.stdout);
   }
 }
 for(const cue of [[{...first,area:[0.9,0.1,0.3,0.3]}],[first,{area:first.area,at:"b2+0.5"}]]){
   const bad=build(head+voice+video+"spotlight: "+JSON.stringify(cue)+"\n\nWait.\n\nGo.","camera.mp4");
   assert.notEqual(bad.status,0,bad.stdout);
   assert.ok(!existsSync(file("requests")),bad.stdout);
 }
 // Both takes contain audio, but the louder second one leaves the first too quiet after mixing.
 const spoken=head+voice+page+"\nOne.\n\nTwo.";
 const count=()=>readFileSync(file("requests"),"utf8").trim().split("\n").length/2;
 const failed=build(spoken);
 assert.equal(JSON.parse(failed.stdout).status,"blocked",failed.stdout);
 assert.match(failed.stdout,/Unverified narration at beat 1/);
 assert.equal(count(),2);
 assert.equal(build(spoken.replace('"engine":"openai","name":"marin"','"name":"marin","engine":"openai"')).status,2);
 assert.equal(count(),2);
 assert.equal(build(spoken.replace("Two.","Three.")).status,2);
 assert.equal(count(),3);
 writeFileSync(file("route.html"),directed("city"));
 writeFileSync(file("story.md"),story);
 const estimate=spawnSync(process.execPath,[cli,"build","story.md","--preflight"],{cwd,encoding:"utf8"});
 assert.equal(estimate.status,0,estimate.stderr);
 assert.equal(JSON.parse(estimate.stdout).timing,"estimated");
 assert.equal(count(),3);
 // This transport returns one second regardless of the number of words.
 const short=build(story);
 assert.match(short.stdout,/measured.*Invalid phase order/);
 assert.equal(count(),4);
 // The shorter measured scene advances the source faster than the estimated speech did.
 writeFileSync(file("route.html"),replay("5/clock.duration"));
 const changed=build(story);
 assert.match(changed.stdout,/measured.*outside recorded interval/);
 assert.equal(count(),4);
 assert.deepEqual(readFileSync(file("film.mp4")),original);
 assert.deepEqual(readFileSync(file("film.report.json")),report);
});
