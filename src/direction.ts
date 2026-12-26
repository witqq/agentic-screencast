import { applyListings, type ListingCue } from "./linked-code.js";
import type { PageMoment } from "./page.js";

export interface ScenePhase<T> {
  id: string;
  /** A time in presentation seconds, a named speech moment or an event id. */
  at: number | string;
  state: T;
  /** Time in the original event log, in seconds. Zero rate freezes it. */
  source?: number;
  rate?: number;
  focus?: string;
  listings?:Record<string,ListingCue>;
  keep?: readonly string[];
  still?: readonly string[];
  sync?: readonly string[];
  read?: number;
  link?: { from: string; to: string; value: string; duration: number };
  /** Each plane has its own clipped parent; other regions stay fixed. */
  views?: Record<string, { x: number; y: number; scale: number; move?: number }>;
}
export interface SceneInstant<T> {
  id: string; state: T; time: number; source: number; elapsed: number;
  start: number; end: number; progress: number;
}
export interface DirectionSample {
  id: string; time: number; source: number;
  reading?:{from:number;to:number;seconds:number};
  takes?:string[];
  listings?:string[];
  focus?: string; link?: string[]; visible: string[];
}
export interface DirectionRuntime {
  starts: number[];
  position?: () => void;
  observed: Map<string,number[]>;
  last?: DirectionSample;
  observe(time: number, crop?: {x:number;y:number;width:number;height:number}): DirectionSample;
}
declare global { interface Window { __scDirection?: DirectionRuntime } }

export function validSceneId(name:string): boolean {
  return typeof name === "string" && /^[A-Za-z][A-Za-z0-9._-]{0,80}$/.test(name);
}

/** Resolve one ordered state without inspecting or modifying a document. */
export function scenePhase<T>(time:number, duration:number, moment:(name:string)=>PageMoment,
  phases:readonly ScenePhase<T>[]) {
  if (!Number.isFinite(time) || !phases.length) throw new Error("Missing scene time or phases");
  const starts:number[]=[], sources:number[]=[], ids=new Set<string>();
  for (const [i,p] of phases.entries()) {
    const start=typeof p.at==="number"?p.at:moment(p.at).start;
    if (!validSceneId(p.id) || ids.has(p.id) || !Number.isFinite(start) || start>=duration ||
        (i===0?start!==0:start<=starts[i-1]!)) throw new Error("Invalid phase order at step "+(i+1));
    ids.add(p.id);
    starts.push(start);
    const previous=phases[i-1];
    const source=p.source??(previous?sources[i-1]!+(start-starts[i-1]!)*(previous.rate??1):0);
    if (!Number.isFinite(source)||source<0||!Number.isFinite(p.rate??1)||(p.rate??1)<0)
      throw new Error(p.id+": invalid source clock");
    sources.push(source);
  }
  const t=Math.max(0,Math.min(time,duration));
  const index=starts.findLastIndex(at=>at<=t);
  const phase=phases[index]!, start=starts[index]!, end=starts[index+1]??duration, elapsed=t-start;
  const instant={id:phase.id,state:phase.state,time:t,source:sources[index]!+elapsed*(phase.rate??1),
    start,end,elapsed,progress:elapsed/(end-start)};
  const link=phase.link;
  const moving=Math.max(0,...Object.values(phase.views??{}).map(v=>v.move??0));
  const read=phase.read??0;
  if (!Number.isFinite(read)||read<0||moving+read>end-start+1e-8) throw new Error(phase.id+": insufficient reading time after camera");
  if (link && (typeof link.value !== "string" || !link.value.trim() ||
      !Number.isFinite(link.duration)||link.duration<=0||link.duration>end-start+1e-8||link.from===link.to))
    throw new Error(phase.id+": invalid transfer");
  return {instant, starts, index, moving, read};
}

/** Shared by the module and the standalone page. All state derives from this seek. */
export function directScene<T>(time:number, duration:number, moment:(name:string)=>PageMoment,
  phases:readonly ScenePhase<T>[], paint?: (instant: SceneInstant<T>)=>void): SceneInstant<T> {
  const {instant,starts,index,moving,read}=scenePhase(time,duration,moment,phases);
  const {time:t,elapsed,start,end}=instant;
  const phase=phases[index]!, link=phase.link;
  paint?.(instant);
  if (typeof document==="undefined") return instant;
  const lookup=(id:string)=>{
    if(!validSceneId(id)) throw new Error(phase.id+": invalid object id");
    const nodes=document.querySelectorAll<HTMLElement>('[data-sc-object="'+id+'"]');
    if(nodes.length!==1) throw new Error(phase.id+": missing or ambiguous object "+id);
    return nodes[0]!;
  };
  document.documentElement.dataset.scPhase=phase.id;
  for(const node of document.querySelectorAll<HTMLElement>("[data-sc-show]"))
    node.hidden=!node.dataset.scShow!.split(/\s+/).includes(phase.id);
  for(const node of document.querySelectorAll<HTMLElement>("[data-sc-object]"))
    node.toggleAttribute("data-sc-primary",node.dataset.scObject===phase.focus);
  const panels=[...new Set(phases.flatMap(p=>Object.keys(p.listings??{})))];
  const listingCheck=panels.length?applyListings(phase.id,panels,phase.listings??{},phase.focus,lookup):undefined;
  const planes=new Set(phases.flatMap(p=>Object.keys(p.views??{})));
  const home={x:0,y:0,scale:1,move:0};
  for(const id of planes) {
    const node=lookup(id),view=phase.views?.[id]??home,prev=phases[index-1]?.views?.[id]??home;
    const move=view.move??0;
    if (![view.x,view.y,view.scale,move].every(Number.isFinite)||view.scale<=0||move<0)
      throw new Error(phase.id+": invalid camera "+id);
    const u=move?Math.min(1,elapsed/move):1, q=u*u*(3-2*u);
    const mix=(a:number,b:number)=>a+(b-a)*q;
    node.style.transformOrigin="0 0";
    node.style.transform="translate("+mix(prev.x,view.x)+"px,"+mix(prev.y,view.y)+"px) scale("+mix(prev.scale,view.scale)+")";
  }
  const required=[...new Set([...(phase.focus?[phase.focus]:[]),...Object.values(phase.listings??{}).map(c=>c.line),...phase.keep??[],...phase.still??[],
    ...phase.sync??[],...(link?[link.from,link.to]:[])])];
  const fade = window.__stage && document.querySelector<HTMLElement>("#__st #__fade");
  const before=window.__scDirection;
  const observed=before?.observed??new Map<string,number[]>();
  let validateLink:(()=>void)|undefined;
  const check=(at:number,crop?:{x:number;y:number;width:number;height:number})=>{
    if(Math.abs(Math.max(0,Math.min(duration,at))-t)>1e-5)throw new Error(phase.id+": stale scene time");
    const visible:string[]=[];
    const frame=crop??{x:0,y:0,width:innerWidth,height:innerHeight};
    const primary=document.querySelectorAll('[data-sc-primary],[data-sc-beat-focus],[data-sc-attention="active"]');
    if(primary.length>1)throw new Error(phase.id+": conflicting attention");
    if(phase.focus && primary[0]!==lookup(phase.focus))throw new Error(phase.id+": missing or wrong focus");
    if(link) validateLink?.();
    // A non-interactive annotation can still cover the subject. Probe its paint
    // order synchronously, restoring the author's input behaviour before returning.
    const probes:Array<{node:HTMLElement;x:number;y:number;id:string}>=[];
    for(const id of required){
      const node=lookup(id), b=node.getBoundingClientRect();
      if(!node.checkVisibility({opacityProperty:true,visibilityProperty:true})||!b.width||!b.height||
          b.left<frame.x-.5||b.top<frame.y-.5||b.right>frame.x+frame.width+.5||b.bottom>frame.y+frame.height+.5)
        throw new Error(phase.id+": unavailable "+id);
      const x=b.left+b.width/2,y=b.top+b.height/2;
      // Test the reading area, not just the centre. Rounded corners need no hit test.
      for (const [px,py] of [[x,y],[b.left+b.width*.12,y],[b.right-b.width*.12,y],
        [x,b.top+b.height*.12],[x,b.bottom-b.height*.12]] as const) {
        probes.push({node,x:px,y:py,id});
      }
      if(phase.sync?.includes(id)&&node.dataset.scState!==phase.id)throw new Error(phase.id+": state mismatch "+id);
      if(phase.still?.includes(id)||(phase.focus===id&&read>0&&elapsed>=moving)){
        const rect=[b.x,b.y,b.width,b.height], key=phase.id+"/"+id;
        const prior=observed.get(key);
        if(prior&&rect.some((n,i)=>Math.abs(n-prior[i]!)>.25))throw new Error(phase.id+": unexpected motion "+id);
        if(!prior)observed.set(key,rect);
      }
      visible.push(id);
    }
    const changed:Array<[HTMLElement|SVGElement,string,string]>=[];
    try {
      for(const el of document.querySelectorAll("*")){
        if(!(el instanceof HTMLElement || el instanceof SVGElement))continue;
        // The edit window already excludes this exact stage fade. Author layers
        // still participate, including overlays during the entrance or exit.
        if(el===fade)continue;
        const css=getComputedStyle(el);
        if(css.pointerEvents!=="none" || !el.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
        const solid=css.backgroundColor.startsWith("rgb(") || css.backgroundImage!=="none" ||
          ["IMG","VIDEO","CANVAS","IFRAME"].includes(el.tagName);
        if(!solid && !probes.some(p=>p.node===el))continue;
        changed.push([el,el.style.pointerEvents,el.style.getPropertyPriority("pointer-events")]);
      }
      for(const [el] of changed)el.style.setProperty("pointer-events","auto","important");
      for(const {node,x,y,id} of probes){
        if(!node.contains(document.elementFromPoint(x,y)))throw new Error(phase.id+": obscured "+id);
      }
      const takes=[...document.querySelectorAll<HTMLVideoElement>("video[data-sc-take]")].map(video=>{
        const id=video.dataset.scObject;
        if(!id||lookup(id)!==video||!visible.includes(id)||Math.abs(video.currentTime-Number(video.dataset.scTake))>.001)
          throw new Error(phase.id+": missing or stale take");
        return id+"@"+video.currentTime.toFixed(4);
      });
      const listings=listingCheck?.(frame);
      return {id:phase.id,time:t,source:instant.source,focus:phase.focus,visible,
        ...(read?{reading:{from:start+moving,to:end,seconds:read}}:{}),
        ...(takes.length?{takes}:{}),...(listings?{listings}:{}),...(link?{link:[link.from,link.to]}:{})};
    }finally{
      for(const [el,p,priority] of changed)el.style.setProperty("pointer-events",p,priority);
    }

  };
  const runtime:DirectionRuntime={starts,observe:check,observed};
  window.__scDirection=runtime;
  let overlay=document.querySelector<HTMLElement>("[data-sc-connector]");
  if(!link){overlay?.remove();return instant;}
  if(!overlay){
    overlay=document.createElement("div");
    overlay.dataset.scConnector="";
    overlay.style.cssText="position:fixed;inset:0;pointer-events:none";
    const line=document.createElement("div"),value=document.createElement("span");
    line.style.cssText="position:absolute;translate:0 -50%;background:var(--sc-card-accent);transform-origin:left center";
    value.style.cssText="position:absolute;transform:translate(-50%,-50%);border-radius:var(--sc-sub-radius);padding:var(--sc-badge-pad-y) var(--sc-badge-pad-x);background:var(--sc-card-bg);color:var(--sc-card-ink);white-space:nowrap";
    value.style.font="600 max(16px,1.55vw)/1.3 var(--sans)";
    overlay.append(line,value);
    for(const side of ["left","right"]){
      const pin=document.createElement("i");
      pin.style.cssText="display:block;position:absolute;top:50%;width:0;height:0;"+side+":0";
      line.append(pin);
    }
    // Size the gradient with a CSS border. A standalone page may supply only the palette.
    const stroke=document.createElement("b");
    stroke.style.cssText="display:block;border-top-style:solid;border-top-color:transparent;border-top-width:var(--rule-size,thin)";
    line.append(stroke);
    const layer=fade?.parentElement;
    if(layer)layer.prepend(overlay);
    else {
      overlay.style.zIndex="2147483645";
      document.documentElement.append(overlay);
    }
  }
  const line=overlay.children[0] as HTMLElement,value=overlay.children[1] as HTMLElement;
  const endpoints=()=>{
    const a=lookup(link.from).getBoundingClientRect(),b=lookup(link.to).getBoundingClientRect();
    const dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2;
    const edge=(r:DOMRect)=>Math.min(.5,r.width/2/Math.abs(dx),r.height/2/Math.abs(dy));
    const lo=edge(a),hi=1-edge(b);
    if(hi<=lo)throw new Error(phase.id+": transfer endpoints overlap");
    return {x:a.x+a.width/2+dx*lo,y:a.y+a.height/2+dy*lo,dx:dx*(hi-lo),dy:dy*(hi-lo)};
  };
  // Keep the moving label between the objects, clear of their text and line numbers.
  const positionAlong=(dx:number,dy:number)=>{
    const chip=value.getBoundingClientRect();
    const inset=Math.min((chip.width/2+2)/Math.abs(dx),(chip.height/2+2)/Math.abs(dy));
    if(inset>=.5)throw new Error(phase.id+": no room to move the transfer label. Separate the objects or shorten the label.");
    return inset+Math.min(1,elapsed/link.duration)*(1-2*inset);
  };
  // Positions are viewport measurements. The overlay lives outside the transformed body.
  runtime.position=()=>{
    const {x,y,dx,dy}=endpoints();
    const bounds=overlay.getBoundingClientRect(), z=bounds.width/overlay.clientWidth;
    Object.assign(line.style,{left:(x-bounds.x)/z+"px",top:(y-bounds.y)/z+"px",
      width:Math.hypot(dx,dy)/z+"px",transform:"rotate("+Math.atan2(dy,dx)+"rad)"});
    value.textContent=link.value;
    const q=positionAlong(dx,dy);
    Object.assign(value.style,{left:(x-bounds.x+dx*q)/z+"px",top:(y-bounds.y+dy*q)/z+"px"});
  };
  validateLink=()=>{
    const {x,y,dx,dy}=endpoints();
    const present=(el:HTMLElement)=>el.isConnected&&el.checkVisibility({opacityProperty:true,visibilityProperty:true});
    if(!present(line)||!line.offsetHeight||!present(value)||value.textContent!==link.value||line.children.length!==3)
      throw new Error(phase.id+": missing transfer");
    const start=line.children[0]!.getBoundingClientRect(),end=line.children[1]!.getBoundingClientRect();
    const chip=value.getBoundingClientRect();
    const q=positionAlong(dx,dy);
    if(Math.hypot(start.x-x,start.y-y)>.6||Math.hypot(end.x-x-dx,end.y-y-dy)>.6||
        Math.hypot(chip.x+chip.width/2-x-q*dx,chip.y+chip.height/2-y-q*dy)>.6)
      throw new Error(phase.id+": detached transfer");
  };
  if (!fade) runtime.position();
  return instant;
}
