// Ворота перед сдачей: чистый ролик проходит, открытый пункт чеклиста или сценарий, исправленный
// после сборки, — нет, и итог называет проверку, которая не прошла.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, renameSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageOutput } from "../../output-set.js";
import { childFailure } from "../support.js";

const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "tests/probe.js");
const rows = Array.from({ length: 12 }, (_, i) => `<p style="margin:10px 40px">Row ${i + 1} — revenue, costs and a note</p>`).join("");

test("handover passes a clean film and fails an open checklist box or a scenario edited after the build", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-handover-"));
  writeFileSync(join(dir, "p.html"), `<!doctype html><html><body style="margin:0;background:#f4f4f4;font:28px sans-serif">
<style>@keyframes s{from{transform:translateX(0)}to{transform:translateX(60px)}} div{animation:s 4s linear infinite}</style><div>${rows}</div></body></html>`);
  writeFileSync(join(dir, "music.wav"), "unused soundtrack in a silent build");
  writeFileSync(join(dir, "CREDITS.md"), "music.wav — fixture, Local test material, CC0\n");
  writeFileSync(join(dir, "input.md"), `# H\nlang: en\nvoice: {"engine":"stub","name":"silent","cps":15}\nframe: {"width":640,"height":360,"fps":10,"scale":1}\nmusic: {"file":"music.wav","bpm":120}\n`
    + `captions: {"style":"subtitle","everywhere":true}\n\n`
    + `## p · page\npage: p.html\nfade: none\nstills: 50% | every 1s\n\nThe page shows the quarter row by row.\n\nEach row names a cost.\n`);
  writeFileSync(join(dir, "checklist.md"), "- [x] brief\n- [x] story\n");
  const env = { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") };
  const b = spawnSync("node", [ENTRY, "build","--details", "input.md", "--out", "draft.mp4", "--narration", "silent"], { cwd: dir, encoding: "utf8", env });
  assert.equal(b.status, 0, childFailure(b));
  const gate = (...flags: string[]) => {
    const r = spawnSync("node", [ENTRY, "handover", ...flags, "input.md", "--film", "draft.mp4"], { cwd: dir, encoding: "utf8", env });
    const out = JSON.parse(r.stdout) as { verdict: string; advisories: { id: string }[];
      checks: Array<{ name: string; passed: boolean; findings: unknown[] }> };
    return { status: r.status, verdict: out.verdict, failed: out.checks.filter((c) => !c.passed).map((c) => c.name),
      checks: out.checks.map(c => c.name), advisories: out.advisories, delivery: out.checks.find(c => c.name === "delivery")?.findings };
  };
  renameSync(join(dir, "checklist.md"), join(dir, "archive.md"));
  assert.deepEqual(gate("--checklist").failed, ["checklist"]);
  const clean = gate();
  assert.deepEqual([clean.status, clean.verdict, clean.failed], [0, "pass", []]);

  renameSync(join(dir, "draft.mp4"), join(dir, "saved.mp4"));
  assert.deepEqual(gate().failed, ["build"], "a report without its film cannot pass");
  writeFileSync(join(dir, "draft.mp4"), "");
  assert.deepEqual(gate().failed, ["build"], "an empty film cannot pass");
  renameSync(join(dir, "saved.mp4"), join(dir, "draft.mp4"));

  const reportFile = join(dir, "draft.report.json");
  const complete = readFileSync(reportFile, "utf8");
  const current = JSON.parse(complete);
  const save = (patch: Record<string, unknown>) => writeFileSync(reportFile, JSON.stringify({ ...current, ...patch }));
  // Publish fixture variants with the real film and companions so integrity checks
  // cannot hide the independent warning, still and narration checks.
  const publish = async (patch: Record<string, unknown>) => {
    writeFileSync(reportFile, complete);
    const staged = await stageOutput(join(dir, "draft.mp4"), []);
    for (const name of Object.keys(current.artifacts)) {
      cpSync(join(dir, name), join(dirname(staged.out), name), { recursive: true });
    }
    const data = { ...current, ...patch };
    delete data.integrity;
    await staged.publish(data, current.result);
  };
  save({ only: "p" });
  assert.deepEqual(gate().failed, ["build"], "a scene preview cannot pass the whole-film gate");
  const hold = { warnings: [{ id: "still-stretch", message: "Read the settled result" }] };
  save(hold);
  const edited = gate();
  assert.deepEqual(edited.failed, ["delivery"], "even an advisory cannot be inserted after publication");
  assert.match(String(edited.delivery), /report changed/);
  await publish(hold);
  const advisory = gate();
  assert.equal(advisory.verdict, "pass", "a reading hold is visible advice, not a demand for decoration");
  assert.equal(advisory.advisories[0]?.id, "still-stretch");
  await publish({ warnings: [{id:"cut",message:"Result is cropped"}] });
  assert.deepEqual(gate().failed,["warnings"], "an actually cropped result remains blocking");
  assert.deepEqual(gate("--technical").failed, ["warnings"], "delegated delivery uses the same blocking warnings");
  writeFileSync(reportFile, complete);
  assert.equal(gate().verdict, "pass");

  writeFileSync(join(dir, "checklist.md"), "- [x] brief\n- [ ] story\n");
  assert.deepEqual(gate().failed, [], "unrelated project notes do not block a film");
  writeFileSync(join(dir, "checklist.md"), "* [ ] captions\n1. [ ] speech\n");
  assert.deepEqual(gate("--checklist").failed, ["checklist"]);
  writeFileSync(join(dir, "checklist.md"), "# Film checklist\n\n- [ ] story\n");
  assert.deepEqual(gate().failed, ["checklist"]);
  renameSync(join(dir, "CREDITS.md"), join(dir, "credit-backup.md"));
  const technical = ["--technical", "--narration", "silent"];
  assert.deepEqual(gate().failed, ["lint", "checklist"], "standalone checks editorial readiness");
  const delegated = gate(...technical);
  assert.equal(delegated.verdict, "pass");
  assert.deepEqual(delegated.checks, ["narration", "build", "delivery", "warnings", "stills"]);
  const alias = join(dir, "alias");
  symlinkSync(dir, alias, "dir");
  assert.equal(gate(...technical, "--film", join(alias, "draft.mp4")).verdict, "pass", "the same stills reached through a directory alias");
  assert.deepEqual(gate(...technical, "--code-style").failed, ["code-style"]);
  assert.ok(current.stills.length >= 2, "the release contains a named still and a periodic still");
  await publish({ stills: [] });
  assert.deepEqual(gate(...technical).failed, ["stills"], "a missing manifest cannot prove a requested frame");
  await publish({ stills: current.stills.slice(0, -1) });
  assert.deepEqual(gate(...technical).failed, ["stills"], "a missing periodic observation blocks");
  const rejected = (result: ReturnType<typeof gate>, cause: RegExp, message: string, failed = ["delivery"]) => {
    assert.deepEqual(result.failed, failed, message);
    assert.match(String(result.delivery), cause, message);
  };
  save({ stills: [], scenes: current.scenes.map((scene: object) => ({ ...scene, frames: 1 })) });
  rejected(gate(...technical), /Scene durations differ/, "shortening reported scenes cannot remove periodic observations");
  save({ stills: [], scenes: current.scenes.map((scene: object) => ({ ...scene, frames: 1, start: 0, end: 0.1 })),
    audit: { ...current.audit, expected: { ...current.audit.expected, frames: 1, duration: 0.1 } } });
  rejected(gate(...technical), /Export audit incomplete/, "declared durations cannot contradict the measured frame count");
  save({ audit: { issues: [] } });
  rejected(gate("--technical"), /Export audit incomplete/, "an empty issue list cannot stand in for measured audit data");
  for (const beat of [
    { index: 0, patch: { start: -100, localStart: 500, spoken: 1000, measuredDuration: 1 } },
    { index: 0, patch: { spoken: current.beats[0].spoken + 0.1 } },
    { index: 0, patch: { spoken: String(current.beats[0].spoken) } },
    { index: 1, patch: { start: 0, localStart: 0 } },
  ]) {
    save({ beats: current.beats.map((old: object, index: number) => index === beat.index ? { ...old, ...beat.patch } : old) });
    rejected(gate(...technical), /inconsistent measured narration/, "matching film bytes cannot vouch for contradictory beat timing");
  }
  save({ beats: current.beats.map((beat: { start: number; localStart: number }) =>
    ({ ...beat, start: beat.start + 0.1, localStart: beat.localStart + 0.1 })) });
  rejected(gate(...technical), /inconsistent measured narration/, "consistent shifted offsets must still match the authored lead");
  save({ audit: { ...current.audit, measured: { ...current.audit.measured, video: {} } } });
  rejected(gate(...technical), /Export audit incomplete/, "an empty video object cannot stand in for measured frames and dimensions");
  await publish({ warnings: undefined });
  assert.deepEqual(gate(...technical).failed, ["warnings"], "missing warnings metadata is not the same as a clean build");
  save({ audit: { ...current.audit, measured: { ...current.audit.measured, audioStreams: 1 } }, audio: { encoded: { truePeak: null } } });
  rejected(gate(...technical), /Export audit incomplete/, "zero signal is different from no audio stream", ["narration", "delivery"]);
  await publish({ narration: "spoken", beats: current.beats.map((beat: { start: number }) => ({
    ...beat, narration: { engine: "recorded", at: beat.start, seconds: 0.1, correlation: 0.9, levelDb: -20 },
  })) });
  assert.deepEqual(gate("--technical", "--narration", "spoken").failed, ["narration"], "positive samples require an audio stream");
  writeFileSync(reportFile, complete);
  renameSync(join(dir, "credit-backup.md"), join(dir, "CREDITS.md"));
  writeFileSync(join(dir, "checklist.md"), "- [x] brief\n- [x] story\n");
  writeFileSync(join(dir, "p.html"), "<p>Stale material</p>");
  rejected(gate(...technical), /Changed scene input: p\.html/, "current source resources are bound to the report");
  const omitPage = (inputs: { path: string }[]) => inputs.filter(input => !input.path.endsWith("p.html"));
  save({ sourceInputs: omitPage(current.sourceInputs), scenes: current.scenes.map(
    (scene: { inputs: { path: string }[] }) => ({ ...scene, inputs: omitPage(scene.inputs) })) });
  rejected(gate(...technical), /Unbound scene input: p\.html/, "an authored page cannot disappear from both lists of inputs");

  // Сценарий правлен после сборки: ролик показывает прежнюю редакцию.
  const later = new Date(Date.now() + 60_000);
  writeFileSync(join(dir, "input.md"), readFileSync(join(dir, "input.md"), "utf8"));
  utimesSync(join(dir, "input.md"), later, later);
  const stale = gate();
  assert.deepEqual([stale.status, stale.verdict, stale.failed], [1, "fail", ["build"]]);
});
