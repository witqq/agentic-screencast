import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { measureNarration, narrationFindings } from "../../narration.js";

test("encoded mix must contain the supplied beat above the background", () => {
  const dir = mkdtempSync(join(tmpdir(),"narration-check-"));
  const ffmpeg: string = createRequire(import.meta.url)("ffmpeg-static");
  const source = join(dir,"voice.wav");
  const tone = (hz: number) => "sine=f="+hz+":d=1:r=48000";
  try {
    execFileSync(ffmpeg,["-loglevel","error","-f","lavfi","-i",tone(353),source]);
    for (const [voice,background,expected] of [[1,0.2,true],[0.001,1,false],[0,1,false],[0,0,false]] as const) {
      const film = join(dir,"mix.m4a");
      execFileSync(ffmpeg,["-y","-loglevel","error","-i",source,"-f","lavfi","-i",tone(733),"-filter_complex",
        "[0:a]volume="+voice+"[v];[1:a]volume="+background+"[b];[v][b]amix=normalize=0","-c:a","aac",film]);
      const evidence = measureNarration(film,source,0,1,"recorded");
      const receipt = {narration:"spoken",audit:{measured:{audioStreams:1}},beats:[{start:0,spoken:1,narration:evidence}]};
      assert.equal(narrationFindings(receipt,"spoken").length===0,expected);
      evidence.engine="stub";
      assert.equal(narrationFindings(receipt,"spoken").length,1);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
