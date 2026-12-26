import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { childFailure, rawOf } from "../support.js";
import type { StripFrame } from "../../strip-sheet.js";
import type { StripCue } from "../../strip.js";
import { cueChanges, locateFrame, parseSource, visualScript } from "../../compiler.js";
import { inspectTrack } from "../../diagnostics.js";

const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;
const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
const header = `# Edit
frame: {"width":640,"height":360,"fps":10}
voice: {"engine":"stub","name":"silent","cps":10}
`;

function project(t: import("node:test").TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "sc-strip-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name: string) => join(dir, name);
  const write = (name: string, body: string) => writeFileSync(file(name), body);
  function invoke(...args: string[]) {
    return spawnSync(process.execPath, [cli, "frames", "story.md", ...args], {
      cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: file("cache") },
    });
  }
  function run(...args: string[]) {
    const result = invoke(...args);
    assert.equal(result.status, 0, childFailure(result));
    return JSON.parse(result.stdout) as { sheet: string; manifest: string; cues: StripCue[];
      frames: (StripFrame & { active: StripCue[]; warnings: string[]; previous?: { changed: boolean } | null; unmatched?: string })[];
      joins: { at: number; duration: number }[] };
  }
  return { dir, file, write, run, invoke };
}

test("the shared reading keeps the destination and contact on screen in both orientations",t=>{
  const {write,run}=project(t);
  for (const name of ["reading.md","dispatch.md","passages.md","route.html","ferry.svg"])
    write(name==="reading.md"?"story.md":name,readFileSync("example/staging/"+name,"utf8"));
  for (const vertical of [false,true]) {
    const preview=run("--strip","--scene","route",...(vertical?["--format","vertical"]:[]));
    const data=JSON.parse(readFileSync(preview.manifest,"utf8"));
    assert.deepEqual(preview.frames.flatMap(f=>f.warnings),[]);
    const result=inspectTrack(data,{scene:"route",object:"parcel",during:{kind:"event",id:"receipt"},
      contact:{with:"target",here:vertical?[.5,1]:[1,.5],there:vertical?[.5,0]:[0,.5],tolerance:1.1}});
    assert.deepEqual(result.findings,[]);
  }
});

test("a local strip seeks only selected ticks, tracks both drawing surfaces and updates an imported resource", t => {
  const { file, write, run } = project(t);
  execFileSync(ffmpeg, ["-v","error","-f","lavfi","-i","sine=frequency=440:duration=1", file("cue.wav")]);
  write("story.md", header + `
captions: {"style":"subtitle","everywhere":true}

## toss · page
page: page.html
duration: 8
zoom: 1
fade: none
events: [{"id":"throw","at":3,"duration":1},{"id":"say","at":"@throw+0.5","speaker":"A","file":"cue.wav","text":"Catch!"}]
sfx: [{"at":"@throw","file":"cue.wav","length":0.3}]
`);
  write("page.html", `<!doctype html><html data-sc-page><link rel="stylesheet" href="base.css">
<body><div data-sc-object="receiver"></div><canvas width="640" height="360"></canvas><script>
window.renderAt = (time, api) => {
  if (time > 0 && (time < 3 || time >= 4.5)) throw Error("outside window");
  const ctx = document.querySelector("canvas").getContext("2d");
  const x = 50 + api.progress(time, "throw") * 540;
  ctx.clearRect(0, 0, 640, 360);
  ctx.fillStyle = "orange";
  if (time === 3.5) {
    ctx.fillRect(-10, 105, 60, 60);
    api.track("ball", {x:-10, y:105, width:60, height:60}, ctx);
  }
  ctx.fillRect(x, 105, 60, 60);
  api.track("ball", {x, y:105, width:60, height:60}, ctx);
};
</script></body></html>`);
  write("base.css", "@import url('paint.css'); body{margin:0}canvas{display:block}[data-sc-object]{position:absolute;left:310px;top:100px;width:80px;height:80px;background:white}");
  write("paint.css", "body{background:#922}");
  const args = ["--strip", "--scene", "toss", "--from", "3s", "--to", "4.5", "--every", ".5"];
  const first = run(...args, "--out", "before.png");
  assert.deepEqual(first, JSON.parse(readFileSync(first.manifest, "utf8")));
  assert.deepEqual(first.frames.map(f => f.at), [3,3.5,4]);
  const balls = (frames: StripFrame[]) => frames.map(f => f.objects.filter(o => o.id === "ball").map(o => o.x));
  assert.deepEqual(balls(first.frames), [[50],[-10,320],[590]]);
  assert.ok(first.frames[1]!.warnings.includes("duplicate: ball"));
  assert.ok(first.frames[1]!.warnings.includes("crop: ball"));
  assert.ok(!first.frames[2]!.warnings.includes("duplicate: ball"));
  assert.ok(first.frames[1]!.warnings.some(text => text.includes("overlap")));
  assert.ok(first.frames[2]!.warnings.includes("crop: ball"));
  assert.ok(first.frames[1]!.objects.some(o => o.kind === "caption" && o.text === "Catch!"));
  assert.equal(first.frames[0]!.active.find(c => c.kind === "sound")?.end, 3.3);
  assert.equal(first.frames[1]!.active.find(c => c.kind === "voice")?.end, 4.5);
  const next = run(...args, "--inspect", "--compare", first.manifest, "--align", "events", "--out", "check.png");
  // The movement and the line have distinct names but share a sample.
  assert.equal(next.frames[1]!.previous, null);
  assert.match(next.frames[1]!.unmatched ?? "", /locateFrame.*kind.*id/);
  assert.equal(next.frames[2]!.previous?.changed, false);
  assert.ok(next.frames.every(f => f.cached));
  assert.deepEqual(balls(next.frames), balls(first.frames));
  assert.deepEqual(next.frames[1]!.warnings, first.frames[1]!.warnings);
  assert.notDeepEqual(readFileSync(first.sheet), readFileSync(next.sheet));
  assert.deepEqual(readFileSync(first.frames[1]!.file), readFileSync(next.frames[1]!.file));
  write("paint.css", "body{background:#229}");
  const after = run(...args, "--compare", first.manifest, "--out", "after.png");
  assert.ok(after.frames.every(f => !f.cached && f.previous?.changed));
  const pixel = (frame: StripFrame) => rawOf(readFileSync(frame.file), "rgb24", "crop=1:1:120:100");
  assert.ok(pixel(first.frames[1]!)[0]! > pixel(after.frames[1]!)[0]! + 80);
  const single = run("--scene", "toss", "--at", "@say", "--out", "single.png");
  assert.deepEqual(pixel(single.frames[0]!), pixel(after.frames[1]!));
});

test("the last slowed picture can be frozen until, but not at, the edited endpoint",t=>{
  const {dir,file,write,run,invoke}=project(t);
  execFileSync(ffmpeg,["-v","error","-f","lavfi","-i","color=red:s=320x180:r=10:d=2",
    "-vf","drawbox=color=blue:t=fill:enable='eq(n,9)'",file("take.mp4")]);
  const source=(at:number)=>write("story.md",header+`
audio: false

## still · video
file: take.mp4
to: 1
speed: [{"from":0,"to":1,"rate":0.5}]
duration: 2
freezeAt: ${at}
fade: none`);
  const build=(...args:string[])=>spawnSync(process.execPath,[cli,"build","story.md",...args],{
    cwd:dir,encoding:"utf8",env:{...process.env,AGENTIC_SCREENCAST_HOME:file("cache")},
  });
  const strip=["--strip","--out","frozen.png"];
  const one=["--scene","still","--out","single.png"];
  source(1.95);
  for (const flags of [strip,one]) {
    const shot=run(...flags).frames[0];
    assert.ok(rawOf(readFileSync(shot.file),"rgb24","scale=1:1")[2]>200);
  }
  const checked=build("--preflight");
  assert.equal(checked.status,0,childFailure(checked));
  const exported=build("--details","--out","out.mp4");
  assert.equal(exported.status,0,childFailure(exported));
  assert.equal(JSON.parse(exported.stdout).scenes[0].frames,20);
  const pixel=execFileSync(ffmpeg,["-v","error","-ss","1.8","-i",file("out.mp4"),"-frames:v","1","-vf","scale=1:1","-pix_fmt","rgb24","-f","rawvideo","-"]);
  assert.ok(pixel[2]>200);
  source(2);
  for(const result of [invoke(...strip),invoke(...one),build("--preflight"),build("--out","blocked.mp4")]){
    assert.equal(result.status,2);
    assert.match(result.stdout+result.stderr,/freezeAt/);
  }
});

test("slowing the final source frame preserves the next chapter and caption on the strip clock",t=>{
  const {file,write,run,dir}=project(t);
  execFileSync(ffmpeg,["-v","error","-f","lavfi","-i","color=blue:s=320x180:r=10:d=2",file("take.mp4")]);
  write("story.md",header+`
tail: 0
captions: {"style":"subtitle","srt":true,"everywhere":true}

## first · video
part: Opening
file: take.mp4
to: 1
speed: [{"from":0,"to":1,"rate":0.5}]

## last · video
part: Result
file: take.mp4
transition: cut
to: 1
events: [{"id":"done","at":0.2,"text":"Done","duration":0.4}]
`);
  const plan=run("--strip");
  const result=spawnSync(process.execPath,[cli,"build","story.md","--details","--out","posted.mp4"],{
    cwd:dir,encoding:"utf8",env:{...process.env,AGENTIC_SCREENCAST_HOME:file("cache")},
  });
  assert.equal(result.status,0,childFailure(result));
  const film=JSON.parse(result.stdout);
  assert.equal(plan.joins[0].at,2.2);
  assert.equal(film.chapters[1].start,plan.joins[0].at);
  assert.equal(film.scenes[1].start+film.scenes[1].events[0].start,plan.cues.find(c=>c.kind==="caption")!.start);
  assert.match(readFileSync(file("posted.srt"),"utf8"),/00:00:02,400 --> 00:00:02,800\nDone/);
});

test("a named b2 keeps its identity after an insertion even when a different beat is numbered b2", t=>{
  const {write,run}=project(t);
  const story=(lead:string)=>write("story.md", header+"\n## copy · slides.hero\ntitle: Signal\n\n"+lead+"@moment b2\nSend it.");
  story("");
  const first=run("--strip","--out","named.png");
  story("First stop.\n\nSecond stop.\n\n");
  const later=run("--strip","--out","later.png");
  const origin=JSON.parse(readFileSync(first.manifest,"utf8"));
  const current=JSON.parse(readFileSync(later.manifest,"utf8"));
  const address={scene:"copy",frame:0,kind:"beat",id:"b2"};
  const match=locateFrame(origin,current,address);
  assert.equal(match.status,"matched");
  if(match.status==="matched")assert.equal(match.frame.active.find(c=>c.kind==="beat")?.text,"Send it.");
  const generated=later.frames.find(f=>f.active.some(c=>c.id==="b2" && c.named===false))!;
  assert.equal(locateFrame(current,current,{...address,frame:generated.frame}).status,"unstable");
  const changes=cueChanges(first.cues,later.cues).filter(c=>c.id==="b2");
  assert.deepEqual(changes.find(c=>c.named)?.changes,["time"]);
  assert.deepEqual(changes.find(c=>!c.named)?.changes,["added"]);
  delete origin.frames[0].active[0].named;
  delete origin.cues[0].named;
  assert.equal(locateFrame(origin,current,address).status,"unstable");
});

test("two nested edits move an object address and change the recording without changing the corresponding PNG", t => {
  const {file,write,run,invoke}=project(t);
  const tone = (hz:number) => execFileSync(ffmpeg,["-v","error","-y","-f","lavfi","-i","sine=frequency="+hz+":duration=1",file("cue.wav")]);
  write("story.md", header+"\n{{include: index.md}}");
  write("index.md","{{include: opening.md}}\n{{include: dispatch.md}}");
  const edit=(length:number, at:number)=>{
    write("opening.md","## first · page\npage: first.html\nduration: "+length+"\ntail: 0\nfade: none");
    write("dispatch.md","## send · page\npage: page.html\nduration: 4\nzoom: 1\nfade: none\ntransition: cut\nevents: "+
      JSON.stringify([{id:"deliver",at,speaker:"keeper",text:"Private",caption:false,file:"cue.wav"}]));
  };
  write("first.html","<body>Start</body>");
  write("page.html",'<html data-sc-page><body style="background:#456"><div data-sc-object="letter" style="width:48px;height:32px;background:#abc"></div></body></html>');
  tone(410);
  edit(1,1);
  const args=["--strip","--every",".5"];
  const original=run(...args,"--out","earlier.png");
  tone(670);
  edit(2,2);
  const result=run(...args,"--out","later.png","--compare",original.manifest,"--align","events");
  const now=JSON.parse(readFileSync(result.manifest,"utf8"));
  const then=JSON.parse(readFileSync(original.manifest,"utf8"));
  const address={scene:"send",kind:"voice",id:"deliver",object:"letter",frame:15};
  const match=locateFrame(then,now,address);
  assert.equal(match.status,"matched");
  if (match.status!=="matched") return;
  assert.equal(match.frame.frame,25);
  assert.equal(match.frame.time,4.5);
  assert.equal(match.error,0);
  assert.deepEqual(now.cueChanges,[{scene:"send",kind:"voice",id:"deliver",changes:["time","audio"]}]);
  const pair=now.frames.find((f:StripFrame)=>f.scene==="send" && f.frame===25).previous;
  assert.equal(pair.time,2.5);
  assert.equal(pair.changed,false);
  assert.equal(locateFrame(then,now,{...address,id:"lost"}).status,"missing");
  assert.equal(locateFrame(then,now,{...address,object:"missing"}).status,"missing");
  assert.equal(locateFrame(then,{...now,cues:now.cues.concat(now.cues)},address).status,"ambiguous");
  assert.equal(parseSource(file("story.md")).sceneOrigins?.get("send"),"dispatch.md");
  assert.match(invoke("--strip","--align","events").stderr,/--compare/);
});

test("a strip can shrink and expand without replacing edits or following a frame directory symlink", t => {
  const { dir, file, write, run, invoke } = project(t);
  write("story.md", header + "\n## title · slides.chapter\ntitle: Start\nbody: Now\nduration: 2\n");
  const args = ["--strip", "--every", ".5"];
  const first = run(...args);
  assert.equal(run(...args, "--to", ".5").frames.length, 1);
  const next = run(...args);
  assert.deepEqual(next.frames.map(f => f.at), first.frames.map(f => f.at));
  const changed = next.frames.at(-1)!.file;
  writeFileSync(changed, "edited by author");
  assert.match(invoke(...args).stderr, /keep existing material/);
  assert.equal(readFileSync(changed, "utf8"), "edited by author");
  symlinkSync(dir, file("linked-frames"), "dir");
  assert.match(invoke(...args, "--out", "linked.png").stderr, /symlink/);
  assert.match(invoke("--strip", "--every", "0").stderr, /greater than zero/);
  assert.match(invoke("--strip", "--to", "2", "--to", "4").stderr, /Duplicate option --to/);
  assert.match(invoke("--strip", "--evry", "1").stderr, /--evry/);
  assert.match(invoke("--strip", "--timing-from", "final.mp4").stderr, /cannot be used/);
});

test("a faster output holds the last source picture without crossing a cut or dropping the last tick", t => {
  const { file, write, run } = project(t);
  execFileSync(ffmpeg, ["-v","error","-f","lavfi","-i","color=red:s=320x180:r=4:d=2",
    "-vf","drawbox=color=blue:t=fill:enable='eq(n,3)+eq(n,7)'",file("slow.mp4")]);
  write("story.md", header + `
audio: false

## piece · video
file: slow.mp4
to: 1
fade: none

## full · video
file: slow.mp4
transition: cut
fade: none

## still · video
file: slow.mp4
freezeAt: 1.95
transition: cut
duration: 1
fade: none
`);
  const strip = run("--strip");
  const blue = (frame: {file: string}) => rawOf(readFileSync(frame.file), "rgb24", "scale=1:1")[2]! > 200;
  for (const scene of ["piece","full","still"]) {
    const frames = strip.frames.filter(f => f.scene === scene);
    assert.equal(blue(frames[0]!), scene === "still");
    assert.ok(blue(frames.at(-1)!), scene);
  }
  const last = run("--scene", "full", "--at", "100%", "--out", "end.png");
  assert.ok(blue(last.frames[0]!));
});

test("trim and hold determine the playback length even with a shorter event, with no intermediate movie", async t => {
  const { dir, file, write, run } = project(t);
  execFileSync(ffmpeg, ["-v","error","-f","lavfi","-i","color=red:s=640x360:r=10:d=4",
    "-vf","drawbox=color=blue:t=fill:enable='between(t,1.4,1.6)'", file("take.mp4")]);
  write("story.md", header + `
audio: false

## left · video
file: take.mp4
from: 1
to: 3
speed: [{"at":0.5,"hold":1}]
events: [{"id":"short","at":0,"duration":1}]
tail: 0

## right · video
file: take.mp4
transition: cut
duration: 1
`);
  const strip = run("--strip", "--every", ".5", "--from", "1", "--out", "cut.png");
  const path = file("story.md");
  const source = parseSource(path);
  const alone = (await visualScript(path, source, { scene: "left" })).scenes[0]!;
  // Two seconds of clip, one of hold, then the 0.15s join tail rounded up at 10 fps.
  assert.equal(alone.duration, 3.2);
  const left = (await visualScript(path, source)).scenes[0]!;
  assert.equal(left.timeline?.duration, strip.joins[0]!.at);
  assert.ok(left.reading?.status === "known" && left.reading.end === left.duration);
  assert.equal(strip.frames[0]!.source, 1.5);
  assert.ok(rawOf(readFileSync(strip.frames[0]!.file), "rgb24", "scale=1:1")[2]! > 200);
  const boundary = strip.joins[0]!.at;
  assert.ok(boundary >= 3 && strip.frames.some(f => f.scene === "right" && f.time - f.at === boundary));
  assert.deepEqual(readdirSync(dir, {recursive:true, encoding:"utf8"}).filter(name => name.endsWith(".mp4")), ["take.mp4"]);
});
