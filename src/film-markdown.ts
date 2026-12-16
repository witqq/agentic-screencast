import { parseDocument } from "yaml";
import type { CinematicFilm } from "./cinematic.js";
import type { RawScene } from "./source.js";

export function structured(text: string, where: string): unknown {
  const doc = parseDocument(text, { prettyErrors: false, strict: true });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) throw new Error(where + ": " + issue.message);
  return doc.toJS({ maxAliasCount: 0 });
}

export function dictionary(value: unknown, where: string): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error(where + ": expected a mapping");
  return value as Record<string, unknown>;
}

export type PageInput = { state: string; data: Record<string, unknown> };

/** Perform substitution on parsed text only. Source data cannot add fields, cues or scenes. */
export function bindText(scene: RawScene, data: PageInput["data"]): void {
  const text = (input: string) => input.replace(/\{\{([\w.-]+)\}\}/gu, (_, key: string) => {
    let v: unknown = data;
    for (const part of key.split(".")) {
      if (!v || typeof v !== "object" || !Object.hasOwn(v, part))
        throw new Error(scene.id + ": missing data." + key);
      v = (v as Record<string,unknown>)[part];
    }
    if (v === null || typeof v === "object") throw new Error(scene.id + ": expected a scalar at data." + key);
    return String(v);
  });
  for (const beat of scene.beats) {
    beat.text = text(beat.text);
    if (beat.speech) beat.speech = text(beat.speech);
  }
  for (const key of ["title", "body", "kicker", "note"]) if (scene.fields[key]) scene.fields[key] = text(scene.fields[key]!);
}

/** Starter material is authored using the same domain types as the planner. */
export function filmMarkdown(input: unknown, title = "Film"): string {
  const { scenes, ...film } = input as CinematicFilm;
  const lines = ["# " + title];
  function fields(row: object) {
    for (const [k,v] of Object.entries(row)) if (v !== undefined)
      lines.push(k + ": " + (typeof v === "string" ? v : JSON.stringify(v)));
  }
  fields(film);
  for (const { id, kind, beats, ...scene } of scenes) {
    lines.push("", "## " + id + " · motion." + kind);
    fields(scene);
    for (const { text, speech, ...cue } of beats) {
      lines.push("");
      if (Object.keys(cue).length) lines.push("@cue " + JSON.stringify(cue));
      lines.push("> " + text);
      if (speech !== undefined) lines.push("~ " + speech);
    }
  }
  return lines.join("\n") + "\n";
}
