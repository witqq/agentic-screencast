import { copyFileSync, constants, existsSync } from "node:fs";
import { resolve } from "node:path";
import { resolveReport } from "agentic-screencast/compiler";

const { root } = resolveReport(process.cwd());
const examples = resolve(root, "examples/directed-change-event/technical-views");
for (const name of ["dispatch.md", "interface-boundary.md", "policy.md", "cycle.md", "price.mjs"]) {
  const file = resolve(examples, name);
  if (!existsSync(file)) throw new Error("Install the current agentic-report package for " + name);
  if (!existsSync(name)) copyFileSync(file, name, constants.COPYFILE_EXCL);
}
