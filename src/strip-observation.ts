import { namedCue, type FrameStrip } from "./strip-address.js";
import type { SampleObject } from "./scene-browser.js";
import type { StripCue } from "./strip.js";

type Pin = readonly [number,number];
export interface TrackExpectation {
  scene: string;
  object: string;
  /** Check only sampled ticks inside this scene-local cue. */
  during?: Pick<StripCue,"kind"|"id"|"named">;
  /** Maximum observed displacement of the centre in output pixels per second. */
  maxSpeed?: number;
  /** Two normalised points within the observed boxes, defaulting to the centres. */
  contact?: { with:string; here?:Pin; there?:Pin; tolerance:number };
}

export interface TrackFinding {
  code:"missing"|"duplicate"|"outside"|"crop"|"jump"|"contact"|"insufficient";
  scene:string;
  object:string;
  frame?:number;
  time?:number;
  observed?:number;
  hint:string;
}

const centre:Pin=[.5,.5];
function position(box:SampleObject, [x,y]:Pin=centre):Pin {
  return [box.x+x*box.width,box.y+y*box.height];
}
function distance([x,y]:Pin,[a,b]:Pin) { return Math.hypot(x-a,y-b); }

/** Evidence about marked rectangles at captured ticks only. Masks, intervening
 * frames and occlusion require inspecting the images. */
export function inspectTrack(strip:FrameStrip & {width:number; height:number}, rule:TrackExpectation) {
  const {scene,object,during,contact,maxSpeed}=rule;
  if (strip.contract!=="frame-strip/1" || ![strip.width,strip.height].every(n=>Number.isFinite(n)&&n>0))
    throw new Error("Use the frame-strip/1 manifest with output dimensions.");
  const limit=(n:number)=>Number.isFinite(n) && n>=0;
  if (!scene || !object || (maxSpeed!==undefined && !limit(maxSpeed))) throw new Error("Give a scene, an object and a non-negative speed limit.");
  if (contact && (!contact.with || contact.with===object || !limit(contact.tolerance) ||
    [contact.here,contact.there].some(p=>p!==undefined && (!Array.isArray(p)||p.length!==2||p.some(n=>!limit(n)||n>1)))))
    throw new Error("Use another object, normalised points in [0,1] and a tolerance in pixels.");
  const matches=(cue:StripCue)=>cue.scene===scene && cue.kind===during?.kind && cue.id===during.id &&
    (during.named===undefined || namedCue(cue)===during.named);
  if (during && strip.cues.filter(matches).length!==1)
    throw new Error(scene+" / "+during.id+": missing or ambiguous cue. Select a unique name and track.");
  const frames=strip.frames.filter(f=>f.scene===scene && (!during || f.active.some(matches))).sort((a,b)=>a.frame-b.frame);
  const findings:TrackFinding[]=[];
  let previous:{at:number; point:Pin}|undefined;
  let speeds=0,contacts=0;
  for (const frame of frames) {
    const here={scene,frame:frame.frame,time:frame.time};
    const find=(id:string)=>{
      const boxes=frame.objects.filter(box=>box.id===id);
      if (boxes.length!==1) {
        findings.push({...here,object:id,code:boxes.length?"duplicate":"missing",observed:boxes.length,
          hint:boxes.length?"Keep one owner or assign distinct object IDs.":"Check visibility and register the object at this tick."});
        return;
      }
      const box=boxes[0]!;
      const right=box.x+box.width,bottom=box.y+box.height;
      const outside=right<=0 || bottom<=0 || box.x>=strip.width || box.y>=strip.height;
      if (outside || box.x<0 || box.y<0 || right>strip.width || bottom>strip.height)
        findings.push({...here,object:id,code:outside?"outside":"crop",hint:"Inspect the camera and output bounds."});
      return box;
    };
    const box=find(object);
    const other=contact && find(contact.with);
    if (!box) { previous=undefined; continue; }
    const point=position(box);
    if (maxSpeed!==undefined && previous && previous.at<frame.at) {
      const speed=distance(point,previous.point)/(frame.at-previous.at);
      speeds++;
      if (speed>maxSpeed+1e-8) findings.push({...here,object,code:"jump",observed:speed,
        hint:"Check centre displacement, camera movement and the elapsed interval."});
    }
    if (contact && other) {
      const gap=distance(position(box,contact.here),position(other,contact.there));
      contacts++;
      if (gap>contact.tolerance+1e-8) findings.push({...here,object,code:"contact",observed:gap,
        hint:"Check both contact points and the timing against "+contact.with+"."});
    }
    previous={point,at:frame.at};
  }
  if (!frames.length || (maxSpeed!==undefined && !speeds) || (contact && !contacts))
    findings.push({scene,object,code:"insufficient",hint:"Capture the expected objects together. Use --every for adjacent samples."});
  return {scene,object,samples:frames.length,speeds,contacts,findings};
}
