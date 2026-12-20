import type { TakeRect } from "./take-log.js";

export interface CaptureEvent {
  name:string;
  /** Browser performance.timeOrigin + performance.now(), in milliseconds. */
  at:number;
  /** Optional normalized viewport x, y, width, height. */
  rect?:TakeRect;
}

export function importEvents(events:readonly CaptureEvent[],origin:number,now:number,
  marks:Record<string,number>,rects:Record<string,TakeRect>) {
  if(!Number.isFinite(origin)||!Number.isFinite(now)||now<origin)throw new Error("Invalid browser clock");
  const names=new Set<string>();
  for(const {name,at,rect} of events){
    if(typeof name!=="string"||!/^[A-Za-z][\w-]*$/.test(name)||name in marks||names.has(name))
      throw new Error("Invalid or duplicate event name");
    if(!Number.isFinite(at)||at<origin||at>now)throw new Error("Event outside recording: "+name);
    if(rect!==undefined&&(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite)||
        rect[0]<0||rect[1]<0||rect[2]<=0||rect[3]<=0||rect[0]+rect[2]>1||rect[1]+rect[3]>1))
      throw new Error("Invalid event box: "+name);
    names.add(name);
  }
  for(const {name,at,rect} of events){
    marks[name]=(at-origin)/1000;
    if(rect)rects[name]=[...rect];
  }
  return names;
}
