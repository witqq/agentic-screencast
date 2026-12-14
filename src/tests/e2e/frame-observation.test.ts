import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderScene } from "../../render.js";

test("page cache tracks the selected resource of the actual landscape or reframed browser", () => {
  const root = mkdtempSync(join(tmpdir(), "sc-selected-"));
  const entry = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
  const svg = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32"><rect width="64" height="32" fill="${color}"/></svg>`;
  try {
    writeFileSync(join(root, "page.html"), '<picture><source media="(scripting: enabled) and (min-width:250px)" srcset="h&#105;.svg 2x"><img src="lo.svg"></picture>');
    writeFileSync(join(root, "lo.svg"), svg("white"));
    writeFileSync(join(root, "story.md"), '# Selection\nlang: en\nvoice: {"engine":"stub","cps":20}\nframe: {"width":320,"height":180,"fps":10,"scale":2}\n\n## source · page\npage: page.html\nfade: none\n\nRead.\n');
    for (const format of [[], ["--format", "vertical"]]) {
      const keys: string[] = [];
      for (const [i, color] of ["red", "blue", "blue"].entries()) {
        writeFileSync(join(root, "hi.svg"), svg(color));
        execFileSync(process.execPath, [entry, "build","--details", "--source", "story.md", "--out", "demo.mp4", ...format],
          { cwd: root, stdio: "pipe", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(root, "home") } });
        const scene = JSON.parse(readFileSync(join(root, "demo.report.json"), "utf8")).scenes[0];
        assert.equal(scene.cached, i === 2);
        keys.push(scene.key);
      }
      assert.notEqual(keys[0], keys[1]);
      assert.equal(keys[1], keys[2]);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("source observations distinguish raster enlargement from native capture size", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sc-observation-"));
  try {
    writeFileSync(join(dir, "page.html"), '<style>body{margin:0}.target{position:absolute;top:15px;left:8px}.cover{pointer-events:none;position:absolute;top:0;left:0;width:85px;height:55px;background:red;z-index:5}</style><span class="target">left</span><div class="cover"></div><img style="position:absolute;top:65px;width:40px;height:10px" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">');
    const result = await renderScene({ page: "page.html", __src: dir, duration: 1, effects: { fade: { in: 0, out: 0 } } },
      { width: 160, height: 100, fps: 10, scale: 2, at: 0.5, observe: [{ frame: 5, beat: 1 }] });
    const sample = result.observations[0]!;
    assert.equal(sample.md5, result.shots[0]!.md5);
    assert.deepEqual(sample.capture, { width: 320, height: 200 });
    assert.equal(sample.focus, null);
    assert.equal(sample.images[0]!.sourceWidth, 1);
    assert.ok(sample.images[0]!.width * sample.dpr > 50);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
