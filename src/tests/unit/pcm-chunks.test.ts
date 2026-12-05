import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pcmChunks,writePcm} from "../../mix.js";
test('PCM writes are bounded, preserve view offsets and the final partial chunk',()=>{
 const bytes=16*1024*1024;
 const backing=new Float32Array(bytes/4*2+19);
 const samples=backing.subarray(7,backing.length-3);
 samples[0]=0.25;samples[bytes/4]=0.5;samples[samples.length-1]=-0.75;
 const chunks=[...pcmChunks(samples)];
 assert.deepEqual(chunks.map(c=>c.byteLength),[bytes,bytes,36]);
 assert.ok(chunks.every(c=>c.buffer===backing.buffer));
 assert.equal(chunks[0].byteOffset,samples.byteOffset);
 const dir=mkdtempSync(join(tmpdir(),'pcm-chunks-'));
 try {
  const file=join(dir,'track.f32');writePcm(file,samples);
  assert.deepEqual(readFileSync(file),Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
