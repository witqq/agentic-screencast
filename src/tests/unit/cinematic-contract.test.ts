import { parseSource } from "../../source.js";
import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { Ajv2020 as Ajv } from "ajv/dist/2020.js";
import { cinematicJsonSchema, validateCinematicFilm } from "../../cinematic-schema.js";
import { lint } from "../../lint.js";
import { planCinematicFilm, type CinematicFilm } from "../../cinematic.js";
import { CINEMATIC_GENRES, GENRE_DIRECTIONS } from "../../genre.js";
import { prepareCinematic } from "../../generate.js";

const film: CinematicFilm = {
  genre: "product-demo",
  direction: "product-cinema",
  voice: { engine: "stub", name: "silent", cps: 12 },
  scenes: [{
    id: "answer", kind: "proof", climax: true,
    material: { source: "page.html" },
    beats: [{ text: "Результат подтверждён.", target: "answer" }],
  }],
};

test("the public schema accepts narration-linked targets and rejects a separate event timeline", () => {
  const validate = new Ajv().compile(cinematicJsonSchema());
  assert.equal(validate(film), true);
  const positional = { ...film, scenes: [{ ...film.scenes[0]!, at: "b2" }] };
  assert.equal(validate(positional), false);
  assert.throws(() => validateCinematicFilm(positional), /scenes\[0\]\.at: unknown field/);
  const separate = { ...film, scenes: [{ ...film.scenes[0]!, events: [{ name: "result", target: "answer" }] }] };
  assert.equal(validate(separate), false);
  assert.throws(() => validateCinematicFilm(separate), /scenes\[0\]\.events: unknown field/);
  const emptyTarget = { ...film, scenes: [{ ...film.scenes[0]!, beats: [{ text: "Пустая цель.", target: "" }] }] };
  assert.throws(() => validateCinematicFilm(emptyTarget), /scenes\[0\]\.beats\[0\]\.target: expected non-empty string/);
  const fractional = { ...film, frame: { width: 1280.5, height: 720, fps: 25 } };
  assert.equal(validate(fractional), false);
  assert.throws(() => validateCinematicFilm(fractional), /frame\.width: expected positive integer/);
});

test("kinetic names its HTML-only boundary instead of becoming a silent clip no-op", () => {
  const clipped = { ...film, scenes: [{ ...film.scenes[0]!,
    material: { source: "take.mp4" }, beats: [{ text: "Оживляем текст.", motion: "kinetic" }] }] };
  assert.throws(() => validateCinematicFilm(clipped), /motion: kinetic requires HTML material/);
});

test("genre and voice are optional and a speechless beat list needs an explicit duration", () => {
  const validate = new Ajv().compile(cinematicJsonSchema());
  const scene = { id: "stop", kind: "proof", material: { source: "take.mp4" }, beats: [], freezeAt: "@result" };
  const silent = { scenes: [{ ...scene, duration: 2 }], audio: false, sound: false, effects: false, zone: "plain" };
  assert.ok(validate(silent));
  assert.doesNotThrow(() => validateCinematicFilm(silent));
  for (const invalid of [scene, { ...scene, duration: 2, id: "../escape" }, { ...scene, duration: 2, freezeAt: "result" }]) {
    assert.equal(validate({ scenes: [invalid] }), false);
    assert.throws(() => validateCinematicFilm({ scenes: [invalid] }));
  }
});

test("lint uses the same preparation and reports missing material and estimated timing", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-contract-"));
  try {
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(film));
    const info: { seconds?: number } = {};
    const findings = lint(source, info);
    assert.equal(findings.length, 1);
    assert.equal(findings[0]!.id, "cinematic-material");
    assert.ok(info.seconds! > 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("every genre creates a complete distinct arc with real material and a resolved default direction", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-new-"));
  try {
    const entry = resolve(process.cwd(), "dist/agentic-screencast.js");
    const schema = spawnSync(process.execPath, [entry, "schema", "cinematic"], { encoding: "utf8" });
    assert.equal(schema.status, 0, schema.stderr);
    const validate = new Ajv().compile(JSON.parse(schema.stdout));
    const arcs = new Set<string>();
    const materials = new Set<string>();
    for (const genre of CINEMATIC_GENRES) {
      const out = join(dir, `${genre}.md`);
      const created = spawnSync(process.execPath, [entry, "new", genre, "--cinematic", "--out", out], { cwd: dir, encoding: "utf8" });
      assert.equal(created.status, 0, created.stderr);
      const scenario = parseSource(out).cinematicFilm!;
      assert.equal(scenario.genre, genre);
      assert.ok(scenario.scenes.length >= 3, `${genre} is not a complete arc`);
      assert.ok(scenario.scenes.every(scene => existsSync(join(dir, scene.material.source)), `${genre} has missing material`));
      assert.equal(validate(scenario), true);
      assert.ok(planCinematicFilm(scenario).scenes.every(scene => scene.direction === GENRE_DIRECTIONS[genre]));
      const prepared = prepareCinematic(out, { sound: false });
      assert.equal(prepared.src.scenes.length, scenario.scenes.length);
      assert.equal(JSON.parse(readFileSync(prepared.pitchFile, "utf8")).cinematicFilm.genre, genre);
      const narration = scenario.scenes.flatMap(scene => scene.beats.map(beat => beat.text)).join(" ");
      assert.doesNotMatch(narration, /покажите|замените|сформулируйте|назовите|завершите|оставьте|дайте|развивайте|синхронизируйте|вернитесь/i,
        `${genre} speaks in authoring instructions instead of a finished film`);
      arcs.add(scenario.scenes.map(scene => scene.kind).join(">"));
      materials.add(scenario.scenes.map(scene => scene.material.source).join(">"));
    }
    assert.equal(arcs.size, CINEMATIC_GENRES.length, "two genres inherited the same dramatic sequence");
    assert.equal(materials.size, CINEMATIC_GENRES.length, "two genres inherited the same material instead of their own film");
    const verticalOut = join(dir, "reel-vertical.md");
    const vertical = spawnSync(process.execPath, [entry, "new", "reel", "--cinematic", "--format", "vertical", "--out", verticalOut], { cwd: dir, encoding: "utf8" });
    assert.equal(vertical.status, 0, vertical.stderr);
    const preparedVertical = prepareCinematic(verticalOut, { sound: false });
    assert.deepEqual(preparedVertical.src.safe, { top: 170, bottom: 484, left: 65, right: 180 },
      "a native portrait starter must retain the platform safe zone promised by new --format vertical");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("genre supplies direction while film and scene overrides keep their precedence", () => {
  const authored = { ...film, genre: "pitch" as const };
  delete authored.direction;
  assert.equal(planCinematicFilm(authored).scenes[0]!.direction, "pitch");
  authored.direction = "product-cinema";
  assert.equal(planCinematicFilm(authored).scenes[0]!.direction, "product-cinema");
  authored.scenes[0]!.direction = "warm-terminal";
  assert.equal(planCinematicFilm(authored).scenes[0]!.direction, "warm-terminal");
});
