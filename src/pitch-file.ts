import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pitch } from "./source.js";

/** A running recorder or build must keep the same plan even while a preview prepares a different selection. */
export function savePitch(dir: string, pitch: Pitch, alias?: string): string {
  const value = JSON.stringify(pitch);
  const digest = createHash("sha256").update(value).digest("hex");
  // Keep the material base directory and the reusable full-plan alias of existing projects.
  const file = resolve(dir, ".generated-pitch-" + digest + ".json");
  const publish = (name: string) => {
    const temporary = name + "." + randomUUID();
    writeFileSync(temporary, value, {flag:"wx"});
    renameSync(temporary, name);
  };
  if (!existsSync(file) || readFileSync(file, "utf8") !== value) publish(file);
  if (alias) publish(resolve(dir, alias));
  return file;
}
