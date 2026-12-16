#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

const path = "skills/agentic-screencast/agentic-screencast-video.json";
const upstream = "https://api.github.com/repos/witqq/agentic-screencast/contents/" + path + "?ref=main";
const [serverFile, repositoryFile, ...extra] = process.argv.slice(2);

async function read(pathname) {
  return JSON.parse(await readFile(pathname, "utf8"));
}

async function currentMain() {
  const response = await fetch(upstream, {
    headers: { Accept: "application/vnd.github.raw+json", "User-Agent": "agentic-screencast" },
    redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Cannot verify repository main (HTTP " + response.status + ")");
  return response.json();
}

// A Moira download carries the installation's UUID. The catalog also has an owner and slug.
// Resolve owner/slug through discovery before downloading. Compare every executable field.
function definition(source, label) {
  const { id, owner, slug, visibility, ...graph } = source;
  if (!id || !graph.metadata?.version || !Array.isArray(graph.nodes) || !graph.nodes.length ||
      (slug !== undefined && slug !== "agentic-screencast-video") ||
      (owner !== undefined && owner !== "system-moira") ||
      (visibility !== undefined && visibility !== "public")) {
    throw new Error("Invalid Screencast workflow in " + label);
  }
  return graph;
}

try {
  if (!serverFile || extra.length) throw new Error("Usage: node check-workflow.mjs SERVER_EXPORT.json [REPOSITORY_FILE.json]");
  const installed = definition(await read(new URL("./agentic-screencast-video.json", import.meta.url)), "package");
  const server = definition(await read(serverFile), "server export");
  const main = definition(repositoryFile ? await read(repositoryFile) : await currentMain(), "repository");
  const matches = isDeepStrictEqual(server, main) && isDeepStrictEqual(installed, main);
  console.log(JSON.stringify({
    workflow: "moira/agentic-screencast-video",
    installed: installed.metadata.version, server: server.metadata.version,
    repository: main.metadata.version, matches,
  }));
  if (!matches) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof SyntaxError ? "Invalid workflow JSON" : error.message);
  process.exitCode = 2;
}
