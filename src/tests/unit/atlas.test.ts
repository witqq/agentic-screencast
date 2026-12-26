import { test } from "node:test";
import assert from "node:assert/strict";
import { atlasCatalog, atlasMarkdown, findAtlas } from "../../atlas.js";
import { allKinds, FIELD_FORMATS } from "../../schema.js";
import { parseOverlay } from "../../overlay.js";

test("focused lookup links to the schema without dumping the catalog", () => {
 const [item] = findAtlas("slides.hero");
 assert.ok(item && "help" in item && item.help === "references/slides.md");
 assert.ok(!("fields" in item));
});

test("the atlas finds re-exports, motion kinds and methods supplied directly to renderAt", () => {
  for (const [name, group] of [
    ["observeSubject", "agentic-screencast/capture"], ["followSubject", "agentic-screencast/footage"],
    ["eventSchema", "agentic-screencast/compiler"], ["createPageTimeline", "agentic-screencast/page"],
    ["planTakes", "agentic-screencast/compiler"], ["locateFrame", "agentic-screencast/compiler"],
    ["inspectTrack","agentic-screencast/diagnostics"], ["sequence","timeline"],
    ["checkFrames", "agentic-screencast/diagnostics"], ["transfer", "timeline"], ["motion.reveal", "motion"],
  ]) {
    assert.ok(findAtlas(name).some(item => item.name === name && item.group === group), name);
    assert.ok(atlasMarkdown().includes("`" + name + "`"), name);
  }
});

test("atlas discovers every registered kind and exact overlay keys; unknown keys remain refused",()=>{
 const c=atlasCatalog();
 assert.equal(c.kinds.length,allKinds().length);
 assert.deepEqual(c.fields,FIELD_FORMATS);
 assert.ok(c.overlay.titles?.includes('style'));
 assert.ok(c.overlay.actions?.includes('order'));
 const valid={titles:[{at:1,text:'Result',style:'fade'}]};
 assert.throws(()=>parseOverlay(JSON.stringify(valid)),/expected/u);
 assert.doesNotThrow(()=>parseOverlay(JSON.stringify({titles:[{at:1,text:'Result',style:'rise'}]})));
 assert.throws(()=>parseOverlay(JSON.stringify({titles:[{at:1,text:'Result',invented:'fade'}]})),/invented/u);
 for(const kind of c.kinds)assert.ok(atlasMarkdown().includes('`'+kind.name+'`'));
 assert.ok(c.examples.includes('example/story.md'));
 assert.ok(c.examples.includes('example/staging/reading.md'));
 assert.equal(c.templates.length,6);
});
