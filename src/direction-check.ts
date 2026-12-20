import type { DirectionSample } from "./direction.js";

/** Compare the display observations with the measured plan including cached segments. */
export function directionFailures(expected: readonly DirectionSample[], frames: readonly {frame:number;direction?:DirectionSample}[], fps:number) {
  const actual=new Map(frames.map(f=>[f.frame,f.direction]));
  const issues:string[]=[];
  for(const plan of expected) {
    const frame=Math.round(plan.time*fps), seen=actual.get(frame);
    if(!seen || plan.id!==seen.id || seen.focus!==plan.focus || Math.abs(seen.source-plan.source)>1e-6 ||
       !Number.isFinite(seen.source) || JSON.stringify(seen.link)!==JSON.stringify(plan.link) ||
       JSON.stringify(seen.takes)!==JSON.stringify(plan.takes) ||
       JSON.stringify(seen.listings)!==JSON.stringify(plan.listings) ||
       JSON.stringify(seen.visible)!==JSON.stringify(plan.visible))
      issues.push(plan.id+" frame "+frame+": phase not confirmed");
  }
  return issues;
}
