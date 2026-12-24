import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { VoiceData } from "./types.js";

const home=homedir(), config=join(home,".config"), dir=join(config,"agentic-screencast");
export const defaultsFile=join(dir,"defaults.json");
const anna=join(dir,"anna"), profileFile=join(anna,"profile.json");
export const hasAnna=()=>Boolean(lstatSync(profileFile,{throwIfNoEntry:false}));
export const defaultLiveModel = "gpt-live-1.2";
export const isLiveModel = (model: unknown) => model === defaultLiveModel || model === "gpt-live-1.1";
export const projectVoice=(name:unknown):name is string=>typeof name==="string"&&/^voice_[A-Za-z0-9_-]{1,122}$/.test(name);
export const anna20="asetrate=25800,aresample=24000,atempo=0.955198,equalizer=f=5800:t=q:w=1.15:g=-1.3";
const invalid=()=>new Error("OpenAI: Check the local voice profile, owner and permissions. Use a private file (0600) without links.");

function privateConfig(personal:boolean) {
  const file=personal?profileFile:defaultsFile;
  try {
    const uid=process.getuid?.();
    if(uid===undefined)throw invalid();
    for(const path of [home,config,dir,...(personal?[anna]:[])]) {
      const stat=lstatSync(path);
      if(!stat.isDirectory()||stat.uid!==uid||(stat.mode&0o022))throw invalid();
    }
    if(!lstatSync(file).isFile())throw invalid();
    const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try {
      const st=fstatSync(fd);
      // A legacy defaults file can be readable inside the owner's private directory.
      if(!st.isFile()||st.uid!==uid||st.nlink!==1||st.size>131072||
        ((st.mode&0o777)!==0o600&&(personal||(lstatSync(dir).mode&0o077)||(st.mode&0o022))))throw invalid();
      return JSON.parse(readFileSync(fd,"utf8"));
    } finally {closeSync(fd);}
  } catch {throw invalid();}
}

function profile(model:unknown = defaultLiveModel,id:unknown,instructions:unknown,preset?:unknown) {
  if(!isLiveModel(model)||!projectVoice(id)||
    (instructions!==undefined&&(typeof instructions!=="string"||!instructions.trim()))||
    (preset!==undefined&&preset!=="anna-20"))throw invalid();
  const fingerprint=createHash("sha256").update(JSON.stringify([model,id,instructions,preset,preset&&anna20])).digest("hex");
  return {name:id,model,instructions,preset,fingerprint};
}

function localVoice(data:VoiceData) {
  if(data?.engine!=="openai")throw invalid();
  return profile(data.model,data.name,data.instructions);
}

/** Save only the local reference. A changed project voice must be selected again. */
export function starterVoice(data:VoiceData|undefined) {
  if(!data)return hasAnna()?{engine:"openai",name:"Анна"}:undefined;
  if(data.engine!=="openai"||!projectVoice(data.name))return data;
  const {fingerprint}=localVoice(data);
  return {engine:"openai",name:"local",profile:fingerprint,pitch:data.pitch,rules:data.rules};
}

export function readProfile(voice:VoiceData) {
  const personal=voice.name==="Анна";
  const fields=["engine","name","pitch","rules","profile"];
  if(Object.keys(voice).some(k=>!fields.includes(k)))throw invalid();
  const data=privateConfig(personal);
  if(!personal) {
    const selected=localVoice(data?.voice);
    if(voice.profile!==selected.fingerprint)
      throw new Error("OpenAI: Local voice changed. Restore the selected profile or choose a voice explicitly.");
    return selected;
  }
  if(!data||typeof data.instructions!=="string"||
    Object.keys(data).some(k=>!["model","voiceId","instructions","preset"].includes(k)))throw invalid();
  const selected=profile(data.model,data.voiceId,data.instructions,data.preset);
  if(voice.profile!==undefined&&voice.profile!==selected.fingerprint)
    throw new Error("OpenAI: The local profile changed during this build.");
  return selected;
}

export const isProfile=(voice:VoiceData)=>voice.name==="Анна"||voice.name==="local";
