import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parseSource, planTakes, sceneSchema, speechPlan, storyboardPages, takeSheetSchema, type TakeSheet, visualScript } from "../../compiler.js";
import { PRODUCT_ROOT } from "../../self-hash.js";
import { generate } from "../../generate.js";
import { ff } from "../../voice/audio.js";

function example(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "sc-shared-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const write = (name:string, text:string) => {
    const path = join(dir, name);
    writeFileSync(path, text);
    return path;
  };
  return {dir, write};
}

test("only a selected field may expand a private recording, never text or a dropped translation", async t=>{
  const {write,dir}=example(t);
  const sheet:TakeSheet={roles:{actor:"v1"},cues:[{id:"aside",speaker:"actor",text:"Hidden",caption:false,at:0}]};
  const file=write("private.json",JSON.stringify(sheet));
  const key=planTakes(file)[0].key;
  sheet.recordings={[key]:"whisper.wav"};
  write("private.json",JSON.stringify(sheet));
  ff(["-f","lavfi","-i","sine=duration=0.3",join(dir,"whisper.wav")]);
  const scene=['# Read','lang: en','voice: {"engine":"stub"}','captions: {"style":"subtitle","everywhere":true,"srt":true}',
    '', '## day · slides.hero','title: Day','duration: 3',''].join("\n");
  const unsafe=write("unsafe.md",scene+"Night falls.\nevents: {{takes: private.json}}");
  assert.throws(()=>parseSource(unsafe),/before narration/);
  const root=write("story.md",scene+"events: {{takes: missing.json}}\nevents.ru: {{takes: private.json}}");
  const ru=parseSource(root,{lang:"ru"});
  assert.equal(JSON.parse(ru.scenes[0].fields.events)[0].file,"whisper.wav");
  assert.doesNotMatch(JSON.stringify(await visualScript(root,ru,{audience:true})),/Hidden|whisper|private/);
  assert.throws(()=>parseSource(root),/missing\.json/);
});

test("sheet timing accepts references within that sheet, never scene beat indices",t=>{
  const {write}=example(t);
  const validate=new Ajv2020().compile(takeSheetSchema);
  for (const fields of [{at:"b1"},{caption:{start:"b1.end"}},{caption:{end:"b1+1"}}]) {
    const book={roles:{a:"v1"},cues:[{id:"a",text:"Yes",at:0,speaker:"a",...fields}]};
    assert.equal(validate(book),false);
    assert.throws(()=>planTakes(write("sheet.json",JSON.stringify(book))),/beat anchor/);
  }
});

test("only the selected board image must be present, and a recording session reports skipped artwork",t=>{
  const {write}=example(t);
  const path=write("story.md",'# Read\nvoice: {"engine":"stub"}\n\n## ready · slides.hero\ntitle: Ready\nduration: 2\n\n{{board: book.md#port}}');
  const image=(file:string)=>write("book.md","<!-- fragment: port -->\n![port]("+file+")\nHello!\n<!-- /fragment -->");
  image("future.png");
  assert.throws(()=>parseSource(path),/future.png/);
  for (const options of [{onlyScene:"ready"},{exceptScene:"port"}]) {
    const output=generate(parseSource(path,options),options);
    assert.deepEqual(Object.keys(output.pages),["ready"]);
  }
  const options={recording:true};
  assert.deepEqual(generate(parseSource(path,options),options).skipped,[{id:"port",kind:"image",file:"future.png"}]);
  image("../outside.png");
  assert.throws(()=>parseSource(path,options),/relative path/);
});

test("public reading pages, shot and cast plan bind to the same words and preserve the source owner", t => {
  const dir = join(PRODUCT_ROOT,"example","staging");
  const reading = parseSource(join(dir,"reading.md"));
  const validate = new Ajv2020({strict:false}).compile(sceneSchema());
  for (const scene of reading.scenes) assert.ok(validate(scene), JSON.stringify(validate.errors));
  const takes = planTakes(join(dir,"cast.json"));
  assert.deepEqual(takes.map(c=>c.id),["signal","answer"]);
  const sheet:TakeSheet = JSON.parse(readFileSync(join(dir,"cast.json"),"utf8"));
  for (const [i,take] of takes.entries()) {
    assert.equal(reading.sceneOrigins?.get(take.id),"passages.md#"+take.id);
    sheet.cues[i].text=reading.scenes.find(s=>s.id===take.id)!.fields.body;
  }
  assert.deepEqual(planTakes(example(t).write("literal.json",JSON.stringify(sheet))),takes);
  assert.equal(reading.sceneOrigins?.get("route"),"dispatch.md");
});

test("a page break, a speaker and the reading budget split a passage without moving its next illustration", t => {
  const { write } = example(t);
  const content = "## In transit\n\n" + "Next stop. ".repeat(15) + "\n---\n*The door opens.*\n\n**Lee.** Hello!";
  const pages = storyboardPages("stop", content);
  assert.equal(pages.length, 4);
  assert.deepEqual(pages.slice(-2).map(p=>p.text), ["The door opens.", "Lee. Hello!"]);
  const root = write("story.md", "# Day\nvoice: {\"engine\":\"stub\"}\naudio: false\n\n{{board: text.md#stop}}\n{{board: text.md#end}}");
  const update = (extra:string) => write("text.md", [
    "<!-- fragment: stop -->", content, extra, "<!-- /fragment -->",
    "<!-- fragment: end -->","![sky](sky.svg)", "Home.", "<!-- not for the reader -->", "<!-- /fragment -->",
  ].join("\n"));
  write("sky.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"></svg>');
  update("");
  const before = parseSource(root);
  update("**Lee.** Good evening.");
  const after = parseSource(root);
  assert.equal(after.scenes.length, before.scenes.length + 1);
  assert.deepEqual(before.scenes.at(-1),after.scenes.at(-1));
  assert.equal(after.scenes.at(-1)?.id, "end");
  assert.equal(after.scenes.at(-1)?.fields.body, "Home.");
  assert.equal(after.scenes.at(-1)?.fields.image, "sky.svg");
  assert.throws(()=>storyboardPages("item", "x".repeat(130)), /split the long word/);
  assert.throws(()=>storyboardPages("item", "## Seen\n\n<!-- hidden"), /comment/);
  assert.throws(()=>storyboardPages("item", "Text ![icon](x.png)"), /own line/);
});

test("local cast choices follow the role, text and direction, independently of placement, gain and caption grouping", async t => {
  const {dir,write} = example(t);
  write("roles.json", JSON.stringify({north:"n-v1", south:"s-v3"}));
  const sheet:TakeSheet = {roles:"roles.json", cues:[
    {id:"first",speaker:"north",text:"Here!",at:0.1, caption:{group:"call"}},
    {id:"second",speaker:"south",text:"Here!",at:"@first",caption:{group:"call"},direction:"urgent"},
  ]};
  const valid = new Ajv2020().compile(takeSheetSchema);
  assert.ok(valid(sheet), JSON.stringify(valid.errors));
  const store = () => write("voices.json", JSON.stringify(sheet));
  const file = store();
  const first = planTakes(file);
  assert.notEqual(first[0].key, first[1].key);
  assert.doesNotMatch(JSON.stringify(first), /urgent|Here!|n-v1/);
  sheet.recordings = { [first[0].key]:"n.wav", [first[1].key]:"s.wav" };
  for (const [path,hz] of [["n.wav",500],["s.wav",1500]] as const)
    ff(["-f","lavfi","-i","sine=sample_rate=48000:duration=0.4:frequency="+hz,join(dir,path)]);
  const root = write("story.md", '# Voices\nvoice: {"engine":"stub"}\n\n## call · slides.hero\ntitle: Hello\nduration: 2\nevents: {{takes: voices.json}}');
  sheet.cues[0].at = .6;
  sheet.cues[1].gain = -3;
  assert.deepEqual(planTakes(store()).map(t=>t.status), ["available","available"]);
  const timeline = (await visualScript(root,parseSource(root))).scenes[0].timeline!;
  assert.deepEqual(timeline.events.map(e=>[e.speaker,e.start,e.caption?.text]),[["north",.6,"Here!"],["south",.6,undefined]]);
  sheet.cues[1].direction = "whisper";
  assert.deepEqual(planTakes(store()).map(t=>t.status), ["available","missing"]);
  assert.throws(()=>parseSource(root), /second/);
  sheet.cues[1].direction = "urgent";
  sheet.cues[0].text = "There!";
  assert.deepEqual(planTakes(store()).map(t=>t.status), ["missing","available"]);
  sheet.cues[0].text = "Here!";
  linkSync(join(dir,"n.wav"), join(dir,"alias.wav"));
  sheet.recordings[first[1].key] = "alias.wav";
  assert.throws(()=>planTakes(store()),/distinct recordings/);
  sheet.cues[0].speaker = "missing";
  assert.throws(()=>planTakes(store()),/cues\[0\]/);
});

test("page breaks split the reading without changing words, subtitles or a recorded take", async t => {
  const {dir,write} = example(t);
  const reference = "{{include: book.md#passage}}";
  const root = write("story.md", [
    "# Day", 'voice: {"engine":"stub"}', 'captions: {"style":"subtitle","everywhere":true,"srt":true}',
    "", "## line · slides.hero", "title: Day", "", "@moment here", reference, "", "{{board: book.md#passage}}",
  ].join("\n"));
  const update = (words: string) => write("book.md", "<!-- fragment: passage -->\n"+words+"\n<!-- /fragment -->");
  const one = "Part one --- still here.", two = "Part two.";
  update(one+"\n\n"+two);
  const sheet: TakeSheet = {roles:{a:"v1"}, cues:[{id:"read",speaker:"a",at:.2,text:reference}]};
  const path = write("cast.json",JSON.stringify(sheet));
  const key = planTakes(path)[0].key;
  ff(["-f","lavfi","-i","sine=duration=0.3",join(dir,"take.wav")]);
  write("cast.json",JSON.stringify({...sheet,recordings:{[key]:"take.wav"}}));
  const before = planTakes(path);
  assert.equal(before[0].status,"available");
  assert.equal(parseSource(root).scenes.length,2);
  for (const gap of ["\n\n---\n\n","\n---\n"]) {
    update(one+gap+two);
    const source = parseSource(root);
    assert.deepEqual(source.scenes.slice(1).map(s=>s.fields.body), [one,two]);
    const expected = gap.includes("\n\n") ? [one,two] : [one+" "+two];
    const beats = speechPlan(source).scenes[0].beats;
    assert.equal(beats[0].moment,"here");
    assert.deepEqual(beats.map(b=>b.speech),expected);
    const audience = await visualScript(root,source,{audience:true});
    assert.deepEqual(audience.scenes[0].spans.map(s=>"externalSubtitle" in s && s.externalSubtitle),expected);
    assert.deepEqual(planTakes(path),before);
  }
  update(one+"\n---\nNew words.");
  assert.equal(planTakes(path)[0].status,"missing");
});

test("a nested take sheet resolves the same public passage in the plan and film", t => {
  const {dir,write} = example(t);
  mkdirSync(join(dir,"cast"));
  const words = (line:string) => write("cast/dialogue.md", "<!-- fragment: greet -->\n**"+line+"**\n<!-- private -->\n<!-- /fragment -->");
  words("Morning!");
  write("cast/roles.json", '{"host":"studio-1"}');
  const sheet:TakeSheet = {roles:"roles.json", cues:[
    {id:"welcome",speaker:"host",text:"{{include: dialogue.md#greet}}",at:0},
  ]};
  const save = () => write("cast/cues.json",JSON.stringify(sheet));
  const before = planTakes(save())[0];
  sheet.recordings = {[before.key]:"dry.wav"};
  ff(["-f","lavfi","-i","sine=duration=0.3",join(dir,"cast","dry.wav")]);
  assert.equal(planTakes(save())[0].status,"available");
  const root = write("story.md", '# Voices\nvoice: {"engine":"stub"}\n\n## call · slides.hero\ntitle: Hello\nduration: 2\nevents: {{takes: cast/cues.json}}');
  const cue = JSON.parse(parseSource(root).scenes[0].fields.events)[0];
  assert.equal(cue.text,"Morning!");
  assert.equal(cue.file,"cast/dry.wav");
  const other:TakeSheet = {roles:{guest:"guest-v2"},cues:[{id:"echo",speaker:"guest",at:0,text:"Morning!"}]};
  const guest = write("guest.json",JSON.stringify(other));
  other.recordings = {[planTakes(guest)[0].key]:"cast/dry.wav"};
  write("guest.json",JSON.stringify(other));
  const mixed = write("mixed.md",readFileSync(root,"utf8")+"\n\n## echo · slides.hero\ntitle: Again\nduration: 2\nevents: {{takes: guest.json}}");
  assert.throws(()=>parseSource(mixed),/distinct recordings/);
  words("Evening!");
  assert.equal(planTakes(save())[0].status,"missing");
  assert.throws(()=>parseSource(root),/welcome.*voices --plan/);
  assert.doesNotThrow(()=>parseSource(root,{exceptScene:"call"}));
  sheet.roles = "../roles.json";
  save();
  assert.throws(()=>parseSource(root),/relative path/);
});
