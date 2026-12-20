import { spawnSync } from "node:child_process";
import { FFMPEG, parseLoudnorm } from "./audio.js";
import { anna20 } from "./live-profile.js";

export const pcmInput=["-nostdin","-hide_banner","-f","s16le","-ar","24000","-ac","1","-i","pipe:0"];

export function prepareAnna(pcm:Buffer, preset:unknown) {
  const invalid=()=>new Error("OpenAI: Cannot measure the local narration.");
  function convert(input:Buffer,args:string[]) {
    const result=spawnSync(FFMPEG,[...pcmInput,...args],{input,maxBuffer:80*1024**2});
    if(result.status!==0)throw invalid();
    return result;
  }
  const processed=preset==="anna-20";
  const rate=processed?8000:24000;
  const audio=processed?convert(pcm,["-ar","8000","-f","s16le","pipe:1"]).stdout:pcm;
  const samples=new Int16Array(audio.buffer,audio.byteOffset,audio.length/2);
  const audible=(v:number)=>Math.abs(v)>(processed?48:103);
  const first=samples.findIndex(audible);
  if(first<0)throw invalid();
  const start=Math.max(0,first/rate-(processed ? .23 : .18));
  const end=samples.findLastIndex(audible)/rate+(processed ? .43 : .28);
  // Slice whole 24 kHz samples before piping. atrim can close stdin before
  // the writer has sent a long quiet tail, leaving a spurious EPIPE.
  const input=pcm.subarray(2*Math.round(start*24000),2*Math.round(end*24000));
  const filter=processed?anna20+",":"";
  const meter=convert(input,["-af",filter+"apad=whole_dur=0.4,loudnorm=print_format=json","-f","null","-"]);
  const levels=parseLoudnorm(meter.stderr.toString());
  if(!levels)throw invalid();
  const gain=Math.min((processed?-22.1:-21)-Number(levels.input_i),-1.5-Number(levels.input_tp));
  if(!Number.isFinite(gain))throw invalid();
  return {input,filters:["-af",filter+"volume="+gain.toFixed(3)+"dB"]};
}
