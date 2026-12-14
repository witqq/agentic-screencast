import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {RULES} from "../../rules.js";

test("the skill's offline topic index points to real rules, references and examples",()=>{
  const root=fileURLToPath(new URL("../../../",import.meta.url));
  const index=readFileSync(resolve(root,"skills/agentic-screencast/references/topics.md"),"utf8");
  const guide=readFileSync(resolve(root,"docs/film-craft.md"),"utf8");
  const numbers=new Set([...guide.matchAll(/^## (\d+)\. /gm)].map(m=>m[1]));
  const reachable=new Set(Object.values(RULES).filter(v=>v.startsWith("FC-")).map(v=>v.slice(3)));
  for(const section of index.split(/^## /m).slice(1)) {
    const refs=/^Film craft ([\d, ]+)\./m.exec(section);
    assert.ok(refs,section);
    for(const id of refs[1]!.split(", ")) {
      assert.ok(numbers.has(id),section);
      reachable.add(id);
    }
    for(const link of section.matchAll(/`((?:docs|skills|example)\/[^`]+)`/g)) assert.ok(existsSync(resolve(root,link[1]!)),link[1]);
  }
  assert.deepEqual([...numbers].filter(n=>!reachable.has(n)),[]);
});
