import { existsSync, lstatSync, mkdtempSync, rmSync } from "node:fs";
import { placeFiles } from "./place-files.js";

/** Publish only after both the recording and its metadata have passed validation. */
export function acceptTake(source:string, output:string) {
  for(const path of [output, output+".marks.json"]) {
    if(existsSync(path)&&!lstatSync(path).isFile()) throw new Error("Invalid take destination "+path);
  }
  const dir=mkdtempSync(output+".previous-");
  const files=["",".marks.json"].map(suffix=>({target:output+suffix,source:source+suffix,
    backup:existsSync(output+suffix) ? dir+"/take.webm"+suffix : undefined}));
  try {
    placeFiles(files);
  } catch(error) {
    if(!files.some(f=>f.backup&&existsSync(f.backup))) rmSync(dir,{recursive:true,force:true});
    throw error;
  }
  rmSync(dir,{recursive:true,force:true});
}
