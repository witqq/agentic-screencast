import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {synthesizeOnce} from "../../voice/request.js";
import {voiceKey} from "../../voice/index.js";

test("local substitute uses the saved recording after downstream failure, changes just one key and never resends an unknown charge", async t => {
  const dir = mkdtempSync(join(tmpdir(),"sc-spend-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const calls:string[] = [];
  const file = (text:string) => join(dir,voiceKey(text,{engine:"local-substitute"},"")+".wav");
  const invoke = (text:string, authorized=true,retry?:string,fail=false) =>
    synthesizeOnce(file(text),{authorized,retry},async () => {
      calls.push(text);
      if (fail) throw new Error("disconnected");
      writeFileSync(file(text),"take");
    });
  await assert.rejects(invoke("first",false),/permission/);
  await invoke("first");
  await invoke("second");
  // A failure after the voice write leaves both recordings in the same project.
  await invoke("first");
  await invoke("changed");
  await assert.rejects(invoke("lost",true,undefined,true), /outcome unknown/);
  const marker = JSON.parse(readFileSync(file("lost")+".pending","utf8"));
  await assert.rejects(invoke("lost"),/outcome unknown/);
  await assert.rejects(invoke("lost",true,"wrong"),/outcome unknown/);
  assert.deepEqual(calls,["first","second","changed","lost"]);
  await invoke("lost",true,marker.token);
  assert.equal(calls.length,5);
});
