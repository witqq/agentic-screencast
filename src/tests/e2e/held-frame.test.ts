import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode } from "../../render.js";
import { FFMPEG, FFPROBE } from "../../voice/audio.js";

test("a held frame avoids redundant keyframes while a single flash survives with the same running time", async t => {
  const dir=mkdtempSync(join(tmpdir(),"sc-held-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const png=(color:string)=>execFileSync(FFMPEG,["-v","error","-f","lavfi","-i","color="+color+":s=320x180",
    "-frames:v","1","-f","image2pipe","-c:v","png","pipe:1"]);
  const black=png("black"), white=png("white");
  for (const flash of [false,true]) {
    const name=join(dir,flash?"flash.mp4":"still.mp4");
    const shots=Array.from({length:25},(_,f)=>({f,buf:flash&&f===7?white:black,md5:""}));
    await encode(shots,name,{width:320,height:180,fps:5,scale:1});
    const frames=JSON.parse(execFileSync(FFPROBE,["-v","error","-show_entries","frame=key_frame,best_effort_timestamp_time","-of","json",name],{encoding:"utf8"})).frames;
    assert.equal(frames.length,25);
    assert.equal(Number(frames.at(-1).best_effort_timestamp_time),4.8);
    if (!flash) assert.equal(frames.filter((f:{key_frame:number})=>f.key_frame).length,1);
    const pixels=execFileSync(FFMPEG,["-v","error","-i",name,"-vf","scale=1:1","-f","rawvideo","-pix_fmt","gray","pipe:1"]);
    assert.deepEqual([...pixels].flatMap((p,i)=>p>128?[i]:[]),flash?[7]:[]);
  }
});
