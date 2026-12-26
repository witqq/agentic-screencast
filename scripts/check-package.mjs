#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { checkPackage } from "./package-check-workspace.mjs";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";

const root = realpathSync(".");
const outputFlag = process.argv.indexOf("--output");
const output = resolve(root, outputFlag >= 0 ? (process.argv[outputFlag + 1] ?? "") : "agent_temp_files_local/package-candidate");
const outputRelative = relative(root, output);
if (!outputRelative || outputRelative === ".." || outputRelative.startsWith(`..${sep}`) || isAbsolute(outputRelative)) {
  throw new Error("package candidate output must be a child of the repository root");
}

const required = [
  "package.json",
  "README.md",
  "README.ru.md",
  "docs/reference.md",
  "dist/cinematic.js",
  "dist/animatic.js",
  "example/motion/mechanism-data.md",
  "example/technical-views/policy-story.md",
  "example/storytelling/night.html",
  "example/staging/route.html",
  "example/staging/crossing.html",
  "example/staging/story.md",
  "example/staging/reading.md",
  "example/staging/dispatch.md",
  "example/staging/passages.md",
  "example/staging/ferry.svg",
  "example/staging/cast.json",
  "example/staging/filmed.md",
  "example/staging/show.md",
  "example/shorts/README.md",
  "docs/knowledge.md",
  "docs/directed-scenes.md",
  "example/pages/linked.html",
  "example/pages/call.html",
  "example/pages/replay.html",
  "docs/workflows.md",
  "docs/technique-selection.md",
  "docs/directing.md",
  "docs/combinations.md",
  "docs/atlas.md",
  "dist/compiler.js",
  "skills/agentic-screencast/references/voice.md",
  "skills/agentic-screencast/references/topics.md",
  "LICENSE",
  "dist/agentic-screencast.js",
  "dist/capture.js",
  "dist/capture.d.ts",
  "dist/page.d.ts",
  "dist/page.js",
  "dist/record-ui/index.html",
  "dist/record-ui/index.js",
  "example/story.md",
  "example/agent-video.md",
  "example/kinetic-video.md",
  "example/live-capture.mjs",
  "skills/agentic-screencast/SKILL.md",
  "skills/agentic-screencast/check-workflow.mjs",
  "skills/agentic-screencast/agentic-screencast-video.json",
  "assets/palettes/shared-palettes.json",
];

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const evidence = checkPackage(output, verify);
process.stdout.write(`${JSON.stringify(evidence)}\n`);

function verify(work, consumer) {
  const packedOutput = execFileSync(
    npm,
    ["pack", "--ignore-scripts", "--json", "--pack-destination", work],
    { cwd: root, encoding: "utf8" },
  );
  const packed = JSON.parse(packedOutput);
  if (!Array.isArray(packed) || packed.length !== 1) throw new Error("npm pack did not return one candidate");
  const candidate = packed[0];
  if (candidate?.name !== "agentic-screencast" || candidate?.version !== readManifest(root).version) {
    throw new Error("packed package identity does not match package.json");
  }

  const files = candidate.files.map(({ path, mode }) => ({ path, mode }));
  const paths = files.map(({ path }) => path);
  if (paths.includes("src/page.js")) throw new Error("Page helper emitted outside dist");
  for (const path of required) {
    if (!paths.includes(path)) throw new Error(`package candidate is missing ${path}`);
  }

  const forbidden = paths.filter((path) =>
    /(?:^|\/)(?:\.agentic-screencast|agent_temp_files_local|moira-ws)(?:\/|$)|^example\/(?:slides\/|\.generated-)|^(?:dist|src)\/tests\/|^dist\/slidecast\.js$|\.(?:mp4|wav)$|(?:^|\/)\.env(?:\.|$)/u.test(path),
  );
  if (forbidden.length > 0) throw new Error(`package candidate contains forbidden paths: ${forbidden.join(", ")}`);

  const entry = files.find(({ path }) => path === "dist/agentic-screencast.js");
  if (entry?.mode !== 0o755) throw new Error("package CLI entry is not executable");

  if (basename(candidate.filename) !== candidate.filename || !candidate.filename.endsWith(".tgz")) {
    throw new Error("unexpected package filename");
  }
  const tarball = resolve(work, candidate.filename);
  const archivePaths = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .trim()
    .split("\n");
  if (archivePaths.some((path) => path.includes("../") || path.startsWith("/") || !path.startsWith("package/"))) {
    throw new Error("package archive contains an unsafe path");
  }

  checkInstallation(consumer, tarball, candidate);
  const bytes = readFileSync(tarball);
  return {
    package: `${candidate.name}@${candidate.version}`,
    tarball: {
      filename: basename(tarball),
      bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
    entries: paths.length,
    consumer: "installed CLI usage, compiler and stub-only build passed",
  };
}

function checkInstallation(consumer, tarball, candidate) {
  const consumerCache = resolve(consumer, "npm-cache");
  execFileSync(npm, ["install", "--no-package-lock", "--no-audit", "--no-fund", tarball], {
    cwd: consumer,
    stdio: "pipe",
    env: { ...process.env, npm_config_cache: consumerCache },
  });
  const installed = resolve(consumer, "node_modules/agentic-screencast");
  const graphPath = "skills/agentic-screencast/agentic-screencast-video.json";
  const repositoryGraph = resolve(root, graphPath);
  const bundledGraph = resolve(installed, graphPath);
  const checker = resolve(installed, "skills/agentic-screencast/check-workflow.mjs");
  const checkedWorkflow = JSON.parse(execFileSync(process.execPath, [checker, bundledGraph, repositoryGraph], {
    cwd: consumer, encoding: "utf8",
  }));
  if (checkedWorkflow.matches !== true || checkedWorkflow.status !== "current") {
    throw new Error("Installed workflow differs from the release source");
  }
  const binary = resolve(consumer, "node_modules/.bin/agentic-screencast");
  chmodSync(binary, 0o755);
  const version = execFileSync(binary, ["--version"], { cwd: consumer, encoding: "utf8" }).trim();
  if (version !== candidate.version) throw new Error(`installed CLI reports version ${version}`);
  const help = execFileSync(binary, ["--help"], { cwd: consumer, encoding: "utf8" });
  if (!help.includes("Build reproducible videos") || !help.includes("agentic-screencast build")) {
    throw new Error("installed CLI help is incomplete");
  }
  const capture = execFileSync("node", ["--input-type=module", "-e",
    'import { recordTake, capturePage } from "agentic-screencast/capture"; console.log(typeof recordTake, typeof capturePage)'],
  { cwd: consumer, encoding: "utf8" }).trim();
  if (capture !== "function function") throw new Error("installed capture API is unavailable");
  writeFileSync(resolve(consumer, "page.mts"), `import { createPageTimeline, type AuthoredPageTimeline } from "agentic-screencast/page";
const page: AuthoredPageTimeline = createPageTimeline(8, undefined, [{id:"travel",start:1,end:3}]);
if (page.sequence(2,"travel",["a","b"]) !== "b" ||
  page.mouth(2,"travel",[{start:1,end:1.5,open:1}]) !== 1) throw Error("Timeline edits unavailable");
const parcel = page.transfer(2, "travel", {x:0,y:0}, {x:10,y:0}, {arc:4});
if (parcel.x !== 5 || parcel.y !== -4 || parcel.owner !== "flight") throw Error("Page transfer unavailable");
if (page.progress(4, 2, 6) !== 0.5) throw Error("Page timing unavailable");
const phase = page.direct(2, [{ id: "hold", at: 0, state: 1, rate: 0 }]);
const position = page.take(phase.source, {
  log: { marks: { click: 1 }, size: { width: 800, height: 600 } },
  at: 0, anchor: "click", duration: 5
}, { x: 0, y: 0, width: 400, height: 300 });
if (position.time !== 1) throw Error("Directed replay unavailable");`);
  execFileSync(process.execPath, [resolve(root, "node_modules/typescript/bin/tsc"), "--target", "ES2022", "--module", "NodeNext", "--strict", "page.mts"], { cwd: consumer });
  execFileSync(process.execPath, ["page.mjs"], { cwd: consumer });
  const source = resolve(installed, "example/story.md");
  const scenes = JSON.parse(execFileSync(process.execPath, ["--input-type=module","-e",
    'import { parseSource, sceneSchema, motionSchema } from "agentic-screencast/compiler"; if (!sceneSchema() || !motionSchema()) throw Error("No schema"); console.log(JSON.stringify(parseSource(process.argv[1]).scenes))',source],
    {cwd:consumer,encoding:"utf8"}));
  const checked = JSON.parse(execFileSync(binary, ["build",resolve(installed,"example/storytelling/story.md"),"--check"],{cwd:consumer,encoding:"utf8"}));
  if (checked.audio || checked.scenes[0]?.id !== "reply") throw new Error("Installed wordless page example is unavailable");
  const staged = JSON.parse(execFileSync(binary, ["build",resolve(installed,"example/staging/story.md"),"--check"],{cwd:consumer,encoding:"utf8"}));
  if (staged.audio || staged.scenes.length !== 2 || staged.scenes.some(s => s.events !== 2))
    throw new Error("Installed event example is unavailable");
  const read = JSON.parse(execFileSync(binary, ["build",resolve(installed,"example/staging/reading.md"),"--check"],{cwd:consumer,encoding:"utf8"}));
  const planned = JSON.parse(execFileSync(binary, ["voices","--plan",resolve(installed,"example/staging/cast.json")],{cwd:consumer,encoding:"utf8"}));
  if (read.audio || read.scenes.map(s=>s.id).join()!=="departure,signal,answer,route" ||
    planned.map(t=>t.id).join()!=="signal,answer" || planned.some(t=>t.status!=="missing"))
    throw new Error("The installed reading and take sheet must work without Report or a voice service");
  execFileSync(binary, ["new", "pitch", "--cinematic", "--no-defaults"], { cwd: consumer });
  const starter = JSON.parse(execFileSync(binary, ["build","story.md","--check"], { cwd: consumer, encoding: "utf8" }));
  if (starter.voice.engine !== "stub") throw new Error("Installed starter selected a real voice");
  for (const topic of ["knowledge","workflows","directing","combinations","atlas","directed-scenes"]) {
    if (!readFileSync(resolve(installed,"docs",topic+".md"),"utf8").startsWith("# "))
      throw new Error("Missing knowledge file " + topic);
  }
  if (!Array.isArray(scenes) || scenes.length === 0) throw new Error("installed example has no scenes");
  const keys = JSON.parse(
    execFileSync(
      binary,
      ["build", "--source", source, "--voice-json", JSON.stringify({ engine: "stub", name: "silent", cps: 15 }), "--keys-only"],
      { cwd: consumer, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: resolve(consumer, "data") } },
    ),
  );
  if (!Array.isArray(keys.keys) || keys.keys.length !== scenes.length) {
    throw new Error("installed stub build did not report every example scene");
  }
}

function readManifest(directory) {
  return JSON.parse(readFileSync(resolve(directory, "package.json"), "utf8"));
}
