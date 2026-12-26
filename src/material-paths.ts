/** Read literal asset declarations without opening files, resolving anchors,
 * inspecting private profiles or validating a different language variant. */
export function imageList(value:string) {
  return value.split(/(?<!\\)\|/u).map(file=>file.replace(/\\\|/gu,"|").trim()).filter(Boolean);
}

export function declaredPaths(field:string, value:string):string[] {
  if (["file","page","pageVertical","report","image","fill","after","data"].includes(field))
    return value.trim() ? [value.trim()] : [];
  if (field==="images") return imageList(value);
  if (field==="events" && value.startsWith("{{takes:")) {
    const sheet=/^\{\{takes:\s*([^{}\r\n]+\.json)\s*\}\}$/u.exec(value)?.[1];
    return sheet ? [sheet] : [];
  }
  if (!["overlay","events","transition","pip","music","sfx"].includes(field)) return [];
  let data;
  try { data=JSON.parse(value); } catch { return []; }
  const entries = field==="overlay" ? data?.stickers : Array.isArray(data) ? data : [data];
  if (!Array.isArray(entries)) return [];
  const key = field==="overlay" ? "image" : field==="transition" ? "sound" : "file";
  return entries.flatMap(row=>{
    const path=row?.[key];
    return typeof path==="string" && path.trim() ? [path.trim()] : [];
  });
}
