/** Portable data shared between the browser page and the recording adapter. */
export type TakeRect = [number, number, number, number];
export interface TakeLog {
  marks: Record<string,number>;
  size: { width:number; height:number };
  recordedSize?: { width:number; height:number };
  nativeScale?: number;
  events?: string[];
  rects?: Record<string,TakeRect>;
}

/** Chromium paints from the top left. Encoding can shrink that image and
 * pad the bottom and right without enlarging it beyond its native pixels. */
export function takeGeometry(log:Pick<TakeLog,"size"|"recordedSize"|"nativeScale">) {
  const viewport=log.size, size=log.recordedSize??viewport;
  const nativeScale=log.nativeScale??1;
  if(![viewport.width,viewport.height,size.width,size.height,nativeScale].every(v=>Number.isFinite(v)&&v>0))
    throw new Error("Invalid take geometry");
  const scale=Math.min(size.width/viewport.width,size.height/viewport.height,nativeScale);
  return {size,x:scale*viewport.width/size.width,y:scale*viewport.height/size.height};
}
