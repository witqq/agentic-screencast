import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSource, toPitch } from "../../source.js";
import { animaticSceneIds } from "../../animatic.js";
import { planCinematicFilm } from "../../cinematic.js";

test("one page receives data and state, a named action stays on its sentence across edits", t => {
  const dir = mkdtempSync(join(tmpdir(),"sc-markdown-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const file = join(dir,"story.md");
  const source = `# A trip
data:
  fare: 12
page: station.html
voice:
  engine: stub

## first · motion.proof
material:
  source: track.html

@cue {target: train, motion: still}
The train arrives.

## tickets · page
state: counter

Pay {{fare}} coins.

## last · motion.proof
material:
  source: track.html

@cue {target: door, motion: highlight}
Board here.
`;
  function read(s:string) { writeFileSync(file,s); return toPitch(parseSource(file)); }
  const pitch = read(source);
  const changed = read(source.replace("12","15").replace("@cue {target: door", "Take your bag.\n\n@cue {target: door"));
  assert.deepEqual(pitch.scenes[1]?.pageInput,{state:"counter",data:{fare:12}});
  assert.equal(changed.scenes[1]?.pageInput?.data.fare,15);
  assert.equal(changed.scenes[1]?.beats[0]?.text,"Pay 15 coins.");
  assert.equal(changed.scenes[1]?.page,"station.html");
  assert.deepEqual(changed.scenes.map(s => s.id),["first","tickets","last"]);
  const plan = planCinematicFilm(changed.cinematicFilm!, {last:[{duration:2},{duration:1}]});
  assert.equal(plan.seams.length,0);
  assert.deepEqual(animaticSceneIds(changed,"last"),["tickets","last"]);
  const cross = read(source.replace("state: counter","transition: push 0.6 left"));
  assert.ok(cross.scenes[0]!.tail! >= 0.75);
  const measured = planCinematicFilm(cross.cinematicFilm!, {first:[{duration:2}]});
  assert.ok(measured.scenes[0]!.duration >= 2.75);
  assert.throws(() => read(source.replace("motion.proof","motion.proof\nseam: reveal")),/adjacent/);
  const vertical = read(source.replace("# A trip",'# A trip\nframe: {"width":720,"height":1280,"fps":25}'));
  assert.equal(vertical.format,"vertical");
  assert.ok(vertical.safe);
  for (const frame of ['{"widht":720,"height":1280}', '{"fps":0}'])
    assert.throws(() => read(source.replace("# A trip","# A trip\nframe: " + frame)),/frame/);
  const translated = '# Local\nlang: en\n## one · motion.proof\nmaterial: {"source":"b2.html"}\nmaterial.ru: {"source":"b.html"}\n\n@cue {moment: done}\nReady.\n[ru]\nРаз.\n@cue {moment: done}\nГотово.';
  assert.equal(read(translated).scenes[0]?.page,"b2.html");
  assert.equal(parseSource(file,{lang:"ru"}).scenes[0]?.beats[1]?.moment,"done");
  assert.equal(plan.scenes[1]?.beats[1]?.target,"door");
  assert.equal(plan.scenes[1]?.beats[1]?.start,2);
  assert.throws(() => read(source.replace("fare: 12","other: 1")),/tickets.*data.fare/);
  assert.throws(() => read(source.replace("target: door","traget: door")),/traget/);
  assert.equal(read("# Trip\n## Platform\n\nWait here.").scenes[0]?.kind,"hero");
});

test("closed film settings reject typos and leave author data and voice options open", t=>{
 const dir=mkdtempSync(join(tmpdir(),"sc-fields-"));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,"story.md");
 const read=(header:string)=>{
   writeFileSync(file,"# Notice\n"+header+"\n\n## Welcome\n\nCome in.\n");
   return parseSource(file);
 };
 for(const [field,typo] of [["encode","perset"],["motionBlur","samplees"],["emoji","dire"]] as const)
   assert.throws(()=>read(field+": "+JSON.stringify({[typo]:4})),new RegExp(field+".*"+typo));
 const valid=read('encode: {"preset":"fast","crf":22}\nmotionBlur: {"samples":4}\nemoji: {"dir":"icons"}\ndata: {"label":"free"}\nvoice: {"engine":"custom","accent":"local"}');
 const pitch=toPitch(valid);
 assert.equal(pitch.encode?.preset,"fast");
 assert.equal(pitch.motionBlur?.samples,4);
 assert.equal(pitch.emoji?.dir,"icons");
 assert.equal(valid.voice?.accent,"local");
});
