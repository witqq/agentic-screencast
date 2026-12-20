export interface ListingCue {
  line:string;
  expression?:string;
  /** One-based occurrence, required when repeated. */
  occurrence?:number;
  /** Visible lines in this panel. Omit to open all. */
  show?:readonly string[];
  minPixels?:number;
}

/** Serialized into the stage. Preserve syntax spans and source offsets on every seek. */
export function applyListings(phase:string, panels:readonly string[], cues:Record<string,ListingCue>,
  focus:string|undefined, lookup:(name:string)=>HTMLElement) {
  const ranges:Range[]=[];
  const checks:Array<(frame:DOMRectReadOnly)=>string>=[];
  const fail=(id:string,message:string):never=>{throw new Error(phase+": "+message+" "+id);};
  if(!document.querySelector("style[data-sc-listings]")){
    const css=document.createElement("style");
    css.dataset.scListings="";
    css.textContent=`
      [data-sc-listing]{font-family:var(--mono);background:var(--code-bg);color:var(--code-ink);font-variant-ligatures:none}
      [data-sc-listing] [data-sc-row]{display:block;white-space:pre}
      [data-sc-listing] [data-sc-row]:is([hidden],[data-sc-folded]){display:none}
      [data-sc-listing] [data-sc-row]::before{content:attr(data-sc-row) " ";display:inline-block;box-sizing:content-box;width:var(--sc-row-width);text-align:right;padding:0 var(--space-s);color:var(--code-gutter)}
      [data-sc-listing] [data-sc-current]{background:var(--code-bar)}
      [data-sc-listing] [data-sc-current][data-sc-primary]{box-shadow:var(--code-hl-shadow)}
      ::highlight(sc-linked){background-color:var(--code-line);text-decoration:underline}
      [data-sc-primary]::highlight(sc-linked),[data-sc-primary] *::highlight(sc-linked){background-color:var(--acc);color:var(--code-bg)}
    `;
    document.head.append(css);
  }
  for(const id of panels){
    const panel=lookup(id),cue=cues[id];
    panel.dataset.scListing="";
    const rows=[...panel.querySelectorAll<HTMLElement>("[data-sc-row]")];
    // Include folded rows so reopening one never shifts the code column.
    const digits=rows.reduce((max,row)=>Math.max(max,row.dataset.scRow!.length),1);
    panel.style.setProperty("--sc-row-width",(digits+1)+"ch");
    const visible=new Set(cue?.show);
    for(const name of visible)if(!rows.includes(lookup(name)))fail(id,"unknown visible row");
    for(const row of rows){
      row.toggleAttribute("data-sc-folded",!!cue?.show&&!visible.has(row.dataset.scObject??""));
      row.removeAttribute("data-sc-current");
    }
    if(!cue)continue;
    const row=lookup(cue.line);
    if(!rows.includes(row)||row.hidden||row.hasAttribute("data-sc-folded"))fail(id,"unavailable line");
    row.dataset.scCurrent=phase;
    const source=row.textContent??"",expr=cue.expression??source;
    if(typeof expr!=="string" || !expr.trim() || !Number.isInteger(cue.occurrence??1) || (cue.occurrence??1)<1 ||
       !Number.isFinite(cue.minPixels??16)||(cue.minPixels??16)<=0)fail(id,"invalid listing cue");
    const hits:number[]=[];
    for(let i=source.indexOf(expr);i>=0;i=source.indexOf(expr,i+1))hits.push(i);
    if(hits.length>1&&cue.occurrence===undefined)fail(id,"ambiguous expression");
    const start=hits[(cue.occurrence??1)-1]??fail(id,"missing expression");
    const end=start+expr.length;
    const range=document.createRange(), walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
    const parts:Range[]=[];
    let offset=0;
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      const next=offset+(n.textContent?.length??0);
      if(next>start&&offset<end&&next>offset){
        const part=document.createRange();
        part.setStart(n,Math.max(0,start-offset));
        part.setEnd(n,Math.min(next,end)-offset);
        if(part.toString().trim())parts.push(part);
      }
      if(offset<=start&&start<next)range.setStart(n,start-offset);
      if(offset<end&&end<=next){range.setEnd(n,end-offset);break;}
      offset=next;
    }
    const initial=range.cloneRange();
    ranges.push(range);
    checks.push(frame=>{
      if(range.compareBoundaryPoints(Range.START_TO_START,initial)!==0||range.compareBoundaryPoints(Range.END_TO_END,initial)!==0||
         !window.CSS.highlights.get("sc-linked")?.has(range)||range.toString()!==expr||row.dataset.scCurrent!==phase||
         row.textContent!==source||row.hasAttribute("data-sc-primary")!==(cue.line===focus))
        fail(id,"stale highlight");
      if(!parts.length)fail(id,"empty expression");
      for(const part of parts){
        const token=part.startContainer.parentElement;
        const boxes=part.getClientRects();
        if(!token?.checkVisibility({opacityProperty:true,visibilityProperty:true})||!boxes.length)
          fail(id,"invisible expression");
        for(const r of boxes){
          if(!r.width||r.height<(cue.minPixels??16)||r.left<frame.left||r.right>frame.right||
             r.top<frame.top||r.bottom>frame.bottom)fail(id,"unreadable expression");
          for(const fraction of [.05,.5,.95]){
            if(!token?.contains(document.elementFromPoint(r.left+r.width*fraction,r.top+r.height/2)))
              fail(id,"obscured expression");
          }
        }
      }
      return id+"/"+cue.line+"["+start+","+end+")";
    });
  }
  window.CSS.highlights.set("sc-linked",new Highlight(...ranges));
  return (frame:{x:number;y:number;width:number;height:number})=>{
    if(window.CSS.highlights.get("sc-linked")?.size!==ranges.length)fail(phase,"stale highlight");
    return checks.map(check=>check(new DOMRect(frame.x,frame.y,frame.width,frame.height)));
  };
}
