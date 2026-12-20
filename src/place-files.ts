import { renameSync } from "node:fs";

/** Never pair an old receipt with a new recording on a failed rename. */
export function placeFiles(files:{target:string;source?:string;backup?:string}[]) {
  const undo:Array<()=>void>=[];
  const move=(from:string,to:string)=>{
    renameSync(from,to);
    undo.push(()=>renameSync(to,from));
  };
  try {
    for(const {target,backup} of [...files].reverse()) if(backup) move(target,backup);
    for(const {source,target} of files) if(source) move(source,target);
  } catch(error) {
    for(const restore of undo.reverse()) restore();
    throw error;
  }
}
