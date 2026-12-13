import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pitch } from "./source.js";

/** A running recorder or build must keep the same plan even while a preview prepares a different selection. */
export function savePitch(dir: string, pitch: Pitch): string {
  const value = JSON.stringify(pitch);
  const digest = createHash("sha256").update(value).digest("hex");
  const file = resolve(dir, ".generated-pitch-" + digest + ".json");
  if (!existsSync(file) || readFileSync(file, "utf8") !== value) {
    const temporary = file + "." + randomUUID();
    writeFileSync(temporary, value, {flag:"wx"});
    renameSync(temporary, file);
  }
  return file;
}
