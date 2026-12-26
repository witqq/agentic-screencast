import { lstatSync, mkdirSync, mkdtempSync, rmSync, statSync, type BigIntStats } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { placeFiles } from "./place-files.js";

export interface FrameMove { target: string; source?: string }

// Existing inputs can be reached through hard links as well as symbolic links.
// An omitted scene may still be waiting for its file. Reserve its name in
// the actual directory, even when --out reaches it through a directory alias.
function identity(path: string, stat?: BigIntStats) {
  if (stat) return stat.dev + ":" + stat.ino;
  const parent = statSync(dirname(path), { bigint: true, throwIfNoEntry: false });
  return parent ? parent.dev + ":" + parent.ino + "/" + basename(path) : path;
}

/** A later page may load an earlier frame's destination. Draw and grade in
 * private, then check the entire set, including any retired strip frames. */
export function stageFrames(out: string, inputs: ReadonlySet<string>) {
  const dir = mkdtempSync(resolve(dirname(out), ".frames-"));
  const frameDir = resolve(dir, "frames");
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  process.once("exit", cleanup);
  mkdirSync(frameDir);
  return {
    frameDir,
    temp: (file: string) => resolve(dir, basename(file)),
    close() { cleanup(); process.off("exit", cleanup); },
    publish(moves: FrameMove[]) {
      const originals = new Set<string>();
      for (const input of inputs) {
        const stat = statSync(input, { bigint: true, throwIfNoEntry: false });
        originals.add(identity(input, stat));
      }
      placeFiles(moves.map(({ source, target }, i) => {
        const stat = lstatSync(target, { bigint: true, throwIfNoEntry: false });
        if ((stat && !stat.isFile()) || originals.has(identity(target, stat)))
          throw new Error("Choose a different --out to keep existing material: " + target);
        return { source, target, backup: stat ? resolve(dir, ".previous-" + i) : undefined };
      }));
    },
  };
}
