import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { dirname, basename, resolve } from "node:path";
import { eventSchema, parseEvents, resolveEvents, type SceneEvent } from "./events.js";
import { confinedFile, readInput, readPassage, type ResolvedInput } from "./fragments.js";

type RecordedCue = Extract<SceneEvent, {file: string}>;
export interface TakeSheet {
  /** Actor → versioned profile label. A JSON file can supply the same mapping across scenes. */
  roles: Record<string, string> | string;
  cues: Array<Omit<RecordedCue, "file" | "speaker" | "text"> & {
    speaker: string; text: string; direction?: string;
  }>;
  /** Optional explicit assignment of an existing recording to an exact performance. */
  recordings?: Record<string, string>;
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nonblank = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const jsonPath = { type:"string", pattern:"\\.json$" };
const recording = eventSchema.oneOf.map(entry => entry.properties).find(fields => "file" in fields)!;
const { file: _file, ...cueFields } = recording;
// A standalone sheet has its own cue graph and no narration beat list.
const sheetAnchor = { ...cueFields.at, not:{type:"string",pattern:"^b"} };
const sheetCaption = {anyOf:cueFields.caption.anyOf.map(value => "properties" in value && value.properties
  ? {...value, properties:{...value.properties,start:sheetAnchor,end:sheetAnchor}} : value)};
export const takeSheetSchema = {
  description:"Local recordings. Paths are relative to this JSON file. Use seconds or @id of another cue in the sheet. Run voices --plan to validate dependencies and audio.",
  type:"object", additionalProperties:false, required:["roles","cues"],
  properties: {
    roles:{ anyOf:[jsonPath, {type:"object", propertyNames:cueFields.speaker, additionalProperties:cueFields.text}] },
    cues:{ type:"array", minItems:1, items:{type:"object", additionalProperties:false,
      required:["speaker","text","at","id"], properties:{...cueFields,at:sheetAnchor,caption:sheetCaption,
        text:{...cueFields.text, description:"Spoken words or a full {{include: words.md#key}} reference."},
        direction:{...cueFields.text,description:"Performance instruction. A change requires a new recording."}}} },
    recordings:{ type:"object", propertyNames:{pattern:"^[a-f0-9]{64}$"}, additionalProperties:{type:"string",pattern:"\\.[Ww][Aa][Vv]$"} },
  },
};

function json(root: string, name: string, inputs: ResolvedInput[]) {
  if (!name.endsWith(".json")) throw new Error("Expected a local JSON file: " + name);
  const data = readInput(root, name, inputs);
  let parsed: unknown;
  try { parsed = JSON.parse(data); }
  catch { throw new Error("Invalid JSON in " + name + ". Check the file locally."); }
  if (!object(parsed)) throw new Error(name + ": expected an object");
  return parsed;
}

// Editing the schedule, trim, gain or captions never changes the performance.
function resolveSheet(root: string, name: string, inputs: ResolvedInput[], files = new Map<string,string>()) {
  const book = json(root, name, inputs);
  if (!Array.isArray(book.cues) || !book.cues.length || Object.keys(book).some(k => !["roles","cues","recordings"].includes(k)))
    throw new Error(name + ": expected roles, a nonempty list of cues and optional recordings");
  const base = dirname(name);
  const directory = resolve(root, base);
  const roles = typeof book.roles === "string" ? json(directory, book.roles, inputs) : book.roles;
  if (!object(roles) || Object.entries(roles).some(([k,v]) => !k.trim() || !nonblank(v)))
    throw new Error(name + ": assign a versioned profile label to each speaker");
  const recordings = book.recordings === undefined ? {} : book.recordings;
  if (!object(recordings) || Object.entries(recordings).some(([k,v]) => !/^[a-f0-9]{64}$/.test(k) || !nonblank(v) || !/\.wav$/iu.test(v)))
    throw new Error(name + ": recordings must map performance keys to local WAV files");
  const decisions = book.cues.map((row: unknown, i: number) => {
    const where = name + " cues[" + i + "]";
    if (!object(row) || !nonblank(row.speaker) || !nonblank(row.text) || !Object.hasOwn(roles, row.speaker))
      throw new Error(where + ": supply text and a speaker named in roles");
    const { speaker, text: value, direction, ...cue } = row;
    const text = value.startsWith("{{include:") ? readPassage(directory, value, inputs) : value;
    if (direction !== undefined && !nonblank(direction) || "file" in cue || "duration" in cue)
      throw new Error(where + ": use a nonempty direction and assign audio through recordings");
    const key = createHash("sha256").update(JSON.stringify([speaker, roles[speaker], text, direction ?? ""])).digest("hex");
    const take = recordings[key] as string | undefined ?? "takes/" + key + ".wav";
    if (/^[a-z][\w+.-]*:|^[/\\]|\\/iu.test(take) || take.split("/").some(part => !part || part === ".." || part === "."))
      throw new Error(where + ": keep recordings inside the sheet directory");
    const file = base === "." ? take : base + "/" + take;
    const localFile = confinedFile(directory,take,true);
    const stat = localFile ? statSync(localFile, {bigint:true}) : undefined;
    const local = stat ? stat.dev + ":" + stat.ino : "pending:" + file;
    if (files.has(local) && files.get(local) !== key)
      throw new Error(where + ": different performances need distinct recordings");
    files.set(local, key);
    return {key, file, found:!!stat, event:{...cue, speaker, text, file}};
  });
  const events = parseEvents(JSON.stringify(decisions.map(item => item.event)));
  // A sheet is self-contained. Check its graph without requiring unselected scenes' audio.
  resolveEvents({eventCues:events, beats:[]}, {starts:[], ends:[]}, root, new Set(), () => false);
  return { decisions, events };
}

/** Offline only. No speech, direction or private voice configuration in the result. */
export function planTakes(path: string) {
  const root = dirname(resolve(path));
  const { decisions, events } = resolveSheet(root, basename(path), []);
  const present = new Set(decisions.filter(row => row.found).map(row => row.file));
  resolveEvents({eventCues:events, beats:[]}, {starts:[], ends:[]}, root, new Set(), file => present.has(file));
  return decisions.map(({key,file,found}, i) => ({
    id: events[i]!.id, speaker: events[i]!.speaker!, key, file, status: found ? "available" as const : "missing" as const,
  }));
}

/** Resolve the selected events field only, never prose or an inactive translation. */
export function takeReader(root: string, inputs: ResolvedInput[]) {
  const files = new Map<string,string>();
  const pending = new Map<string,string>();
  const read = (field:string) => {
    const name = /^\{\{takes:[ \t]*([^{}\r\n]+\.json)[ \t]*\}\}$/u.exec(field)?.[1];
    if (!name) throw new Error("Expected events: {{takes: cast.json}}");
    const { events, decisions } = resolveSheet(root, name, inputs, files);
    for (const row of decisions) if (!row.found) pending.set(row.file,name);
    return JSON.stringify(events);
  };
  return {read,pending};
}
