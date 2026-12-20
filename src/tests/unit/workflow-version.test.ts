import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("workflow launch requires local agreement and tolerates only an older main", t => {
  const dir = mkdtempSync(join(tmpdir(), "sc-workflow-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const checker = join(dir, "check-workflow.mjs");
  copyFileSync("skills/agentic-screencast/check-workflow.mjs", checker);
  const graph = (version: string, directive = "start") => ({
    metadata: { name: "Agentic Screencast Video", version }, nodes: [{ id: "first", directive }],
  });
  const local = graph("3.10.0");
  const save = (name: string, data: typeof local) =>
    writeFileSync(join(dir, name), JSON.stringify({ id: name, ...data }));
  save("agentic-screencast-video.json", local);
  function check(server: typeof local & { slug?: string }, main: typeof local & { id?: string }, exit: number, status?: string) {
    save("server.json", server);
    save("main.json", main);
    const result = spawnSync(process.execPath, [checker, "server.json", "main.json"], {
      cwd: dir, encoding: "utf8",
    });
    assert.equal(result.status, exit, result.stderr);
    if (exit === 2) {
      assert.match(result.stderr, /Invalid Screencast workflow/);
      return;
    }
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, status);
    assert.equal(report.canRun, exit === 0);
    assert.equal(report.matches, status === "current");
  }
  check(local, local, 0, "current");
  check(local, graph("3.9.9"), 0, "local-newer");
  check(local, graph("3.10.1"), 1, "repository-newer");
  check(local, graph("3.10.0", "changed"), 1, "same-version-conflict");
  check(graph("3.10.0", "changed"), graph("2.0.0"), 1, "local-conflict");
  check(graph("4.0.0"), local, 1, "local-conflict");
  check(local, graph("invalid"), 2);
  check(local, graph("03.9.9"), 2);
  check({ ...local, slug: "other" }, local, 2);
  check(local, { ...graph("3.9.9"), id: " " }, 2);
  check(local, graph("3.9007199254740993.4"), 1, "repository-newer");
});
