import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { CINEMATIC_DIRECTIONS } from "../../cinematic.js";

const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), "../../agentic-screencast.js");

test("every cinematic direction places captions away from the occupied material zone", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-captions-"));
  try {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `<div style="font:14px sans-serif;border-bottom:1px solid #aaa;padding:2px">Row ${i} · status · owner</div>`).join("");
    const subject = `<div data-cinematic-target="subject">${rows(6)}</div>`;
    writeFileSync(join(dir, "low.html"), `<!doctype html><html data-sc-page><body style="margin:0;background:#fff;height:100vh;display:flex;flex-direction:column;justify-content:flex-end">${subject}</body></html>`);
    writeFileSync(join(dir, "high.html"), `<!doctype html><html data-sc-page><body style="margin:0;background:#fff;height:100vh">${subject}</body></html>`);
    const scenes = [...CINEMATIC_DIRECTIONS.map(direction => ({ direction, material: "low" })),
      ...CINEMATIC_DIRECTIONS.map(direction => ({ direction, material: "high" }))];
    const film = {
      genre: "product-demo", voice: { engine: "stub", name: "silent", cps: 15 }, frame: { width: 320, height: 180, fps: 8 },
      scenes: scenes.map(({ direction, material }) => ({
        id: `${material}-${direction}`, kind: "reveal", direction,
        material: { source: `${material}.html` },
        beats: [{ text: "Смотрим на материал.", target: "subject" }, { text: "Читаем результат." }],
      })),
    };
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(film));
    const result = spawnSync("node", [ENTRY, "build","--details", "--source", source, "--out", "film.mp4"], {
      cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") },
    });
    assert.equal(result.status, 0, result.stderr.slice(-1000));
    const report = JSON.parse(result.stdout) as { captionPlaces?: Array<{ scene: string; position: string }> };
    const places = report.captionPlaces ?? [];
    assert.equal(places.length, CINEMATIC_DIRECTIONS.length * 2);
    for (const place of places) {
      const expected = place.scene.startsWith("low-") ? "top" : "bottom";
      assert.equal(place.position, expected,
        `caption lane intersects the semantic material: ${JSON.stringify(place)}`);
    }

    const verticalSource = join(dir, "vertical.md");
    writeFileSync(verticalSource, filmMarkdown({ ...film,
      scenes: film.scenes.filter(scene => ["low-warm-terminal", "high-editorial"].includes(scene.id)) }));
    const vertical = spawnSync("node", [ENTRY, "build","--details", "--source", verticalSource, "--out", "vertical.mp4", "--format", "vertical"], {
      cwd: dir, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, ".home") },
    });
    assert.equal(vertical.status, 0, vertical.stderr.slice(-1000));
    const portrait = JSON.parse(vertical.stdout) as { captionPlaces?: Array<{ scene: string; position: string }>; warnings: Array<{ id: string; scene?: string }>;
      reframe?: { from: { width: number; height: number } }; scenes: Array<{ reframe?: boolean }> };
    assert.deepEqual(portrait.reframe?.from, { width: 320, height: 180 }, "the cinematic format flag must reframe the landscape source");
    assert.ok(portrait.scenes.every(scene => scene.reframe), "every cinematic page is rendered through the portrait path");
    assert.equal(portrait.captionPlaces?.find(place => place.scene === "low-warm-terminal")?.position, "top");
    assert.equal(portrait.captionPlaces?.find(place => place.scene === "high-editorial")?.position, "bottom");
    assert.deepEqual(portrait.warnings.filter(warning => warning.id === "cut"), [], "portrait crop keeps the focused text whole");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
