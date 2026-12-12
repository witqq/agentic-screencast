import { copyFileSync, constants, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(import.meta.resolve("agentic-report"));
const examples = resolve(dirname(entry), "../../examples/directed-change-event/technical-views");
for (const name of ["dispatch.md", "interface-boundary.md", "policy.md", "cycle.md", "price.mjs"]) {
  const file = resolve(examples, name);
  if (!existsSync(file)) throw new Error("Install agentic-report >=0.23.0 for " + name);
  if (!existsSync(name)) copyFileSync(file, name, constants.COPYFILE_EXCL);
}
