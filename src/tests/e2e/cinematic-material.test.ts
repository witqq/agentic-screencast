import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { CINEMATIC_DIRECTIONS, CINEMATIC_KINDS, planCinematicFilm, type CinematicFilm, type CinematicKind } from "../../cinematic.js";
import { compileCinematicScene } from "../../cinematic-compiler.js";
import { prepareCinematic } from "../../generate.js";
import { cinematicStarter } from "../../genre-starters.js";
import { reframedPageOptions, screenOverlay } from "../../frame-composition.js";
import { renderScene, type RenderScene } from "../../render.js";
import type { Pitch } from "../../source.js";

const CLOCK = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../browser/clock.js"), "utf8");
const STAGE = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../browser/stage.js"), "utf8");

function film(kind: CinematicKind, direction: CinematicFilm["direction"] = "product-cinema"): CinematicFilm {
  return {
    genre: "product-demo",
    direction,
    voice: { engine: "stub", name: "silent", cps: 10 },
    frame: { width: 320, height: 180, fps: 10 },
    scenes: [{
      id: "scene", kind,
      material: { source: "material.html" },
      beats: [
        { text: "Исходное состояние.", target: "subject" },
        { text: "Действие меняет предмет.", target: "subject" },
        { text: "Результат действия.", target: "outcome" },
      ],
    }],
  };
}

function material(): string {
  return `<!doctype html><html data-sc-page><head><meta charset="utf-8"><style>
  body{margin:0;background:var(--bg,#fff);color:var(--ink,#000);font:20px sans-serif}section{margin:30px;padding:20px;background:#cde}#outcome{margin:30px;padding:20px;background:#fdc;transform:rotate(7deg)}
  </style></head><body><section data-cinematic-target="opening">Opening</section><section data-cinematic-target="subject" role="tab" aria-controls="outcome"><div>First part</div><div>Second part</div></section>
  <section role="tab" aria-controls="other">Other</section><div id="outcome" data-cinematic-target="outcome" hidden>Visible result</div><div id="other" hidden>Other panel</div></body></html>`;
}

function prepared(dir: string, current: CinematicFilm, materialOnly = true): { scene: RenderScene; resultAt: number } {
  writeFileSync(join(dir, "material.html"), material());
  const source = join(dir, "film.md");
  writeFileSync(source, filmMarkdown(current));
  const pitch = JSON.parse(readFileSync(prepareCinematic(source).pitchFile, "utf8")) as Pitch;
  const compiled = compileCinematicScene(planCinematicFilm(current).scenes[0]!);
  const scene = pitch.scenes[0]!;
  return {
    scene: { ...scene, duration: scene.duration!, __src: dir, offline: true, beats: 0, caption: "", effects: { ...scene.effects, fade: { in: 0, out: 0 } },
      overlay: materialOnly ? { actions: scene.overlay?.actions ?? [], boops: scene.overlay?.boops ?? [] } : scene.overlay },
    resultAt: compiled.overlay.actions?.at(-1)?.at ?? 0,
  };
}

test("each kind reaches its own real DOM state and restores the baseline on reverse seek", async () => {
  const browser = await chromium.launch();
  try {
    for (const kind of CINEMATIC_KINDS) {
      const dir = mkdtempSync(join(tmpdir(), `cinematic-state-${kind}-`));
      try {
        const current = film(kind);
        if (kind === "reveal") current.scenes[0]!.beats[0]!.target = "opening";
        const { scene, resultAt } = prepared(dir, current);
        const context = await browser.newContext({ viewport: { width: 320, height: 180 } });
        await context.addInitScript({ content: CLOCK });
        await context.addInitScript({ content: STAGE });
        const page = await context.newPage();
        await page.goto(`file://${join(dir, scene.page)}`);
        assert.equal(page.frames().length, 1, `${kind} mounts the source as the only document`);
        await page.evaluate(s => window.__stage.mount(s), scene);
        if (kind === "reveal") {
          const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('[data-cinematic-target="opening"]')!).opacity);
          assert.equal(opacity, "1", "reveal keeps its intro subject visible before the action");
        }
        if (kind === "proof") {
          const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('[data-cinematic-target="subject"]')!).opacity);
          assert.equal(opacity, "1", "proof keeps its intro subject readable before isolating evidence");
        }
        await page.evaluate(t => window.__clock.seek(t), resultAt + 0.2);
        const state = await page.evaluate(() => {
          const opening = document.querySelector('[data-cinematic-target="opening"]')!;
          const subject = document.querySelector('[data-cinematic-target="subject"]')!;
          const outcome = document.querySelector('[data-cinematic-target="outcome"]')!;
          return {
            openingOpacity: getComputedStyle(opening).opacity,
            subjectClass: subject.className, outcomeClass: outcome.className,
            hidden: outcome.hasAttribute("hidden"), display: getComputedStyle(outcome).display,
            transform: getComputedStyle(outcome).transform,
          };
        });
        if (kind === "reveal") {
          assert.match(state.subjectClass, /is-revealed/);
          assert.equal(state.openingOpacity, "0", "reveal retired the distinct intro subject after the action");
        }
        if (kind === "transformation") assert.match(state.outcomeClass, /is-transformed/);
        if (kind === "assembly") {
          assert.match(state.outcomeClass, /is-assembled/);
          assert.equal(state.display, "flex");
        }
        assert.equal(state.hidden, false, `${kind} left the semantic result hidden`);
        if (kind === "mechanism") assert.match(state.outcomeClass, /is-complete/);
        if (kind === "contrast") {
          assert.match(state.outcomeClass, /is-contrasted/);
          assert.equal(state.display, "block", `${kind} replaced the source layout with an invented grid`);
        }
        assert.doesNotMatch(state.transform, /rotate/, `${kind} kept the saved page's inline transform instead of the semantic state`);
        await page.evaluate(() => window.__clock.seek(0));
        const baseline = await page.evaluate(() => ({
          subjectClass: document.querySelector('[data-cinematic-target="subject"]')!.className,
          outcomeClass: document.querySelector('[data-cinematic-target="outcome"]')!.className,
          hidden: document.querySelector('[data-cinematic-target="outcome"]')!.hasAttribute("hidden"),
        }));
        assert.doesNotMatch(baseline.subjectClass, /is-revealed|is-transforming|is-assembling|is-active|active/);
        assert.doesNotMatch(baseline.outcomeClass, /is-result|is-transformed|is-assembled|is-proven|is-complete|is-contrasted/);
        assert.equal(baseline.hidden, true);
        await context.close();
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  } finally { await browser.close(); }
});

test("every kind changes the rendered material rather than only its annotations", async () => {
  for (const kind of CINEMATIC_KINDS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-${kind}-`));
    try {
      const { scene, resultAt } = prepared(dir, film(kind), false);
      const options = { width: 320, height: 180, fps: 10, scale: 1 };
      const before = await renderScene(scene, { ...options, at: 0 });
      const after = await renderScene(scene, { ...options, at: resultAt + 0.2 });
      assert.notEqual(before.shots[0]!.md5, after.shots[0]!.md5, `${kind} left the material unchanged`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("a shared inspection fits both HTML subjects with automatic effects disabled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-explicit-"));
  const browser = await chromium.launch();
  try {
    const current = film("mechanism");
    current.effects = false;
    current.scenes[0]!.beats = [
      { text: "One", target: "price", motion: "inspect" },
      { text: "Two", target: "name", motion: "inspect" },
    ];
    const { scene } = prepared(dir, current, false);
    writeFileSync(join(dir, scene.page), `<!doctype html><html data-sc-page><body style="margin:0">
      <section data-cinematic-target="price" style="position:absolute;top:125px;left:40px;width:100px;height:80px">£124</section>
      <section data-cinematic-target="name" style="position:absolute;top:125px;left:500px;width:100px;height:80px">Alex</section>
    </body></html>`);
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.addInitScript({ content: CLOCK });
    await page.addInitScript({ content: STAGE });
    await page.goto(`file://${join(dir, scene.page)}`);
    await page.evaluate(s => window.__stage.mount(s), scene);
    await page.evaluate(() => window.__clock.seek(1));
    const boxes = await page.locator("[data-cinematic-target]").evaluateAll(nodes =>
      nodes.map(node => { const { left, right, width } = node.getBoundingClientRect(); return { left, right, width }; }));
    assert.equal(boxes.length, 2);
    for (const box of boxes) assert.ok(box.width > 100 && box.left >= 0 && box.right <= 640, JSON.stringify(boxes));
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("production material uses one DOM and restores its baseline in every direction", async () => {
  const browser = await chromium.launch();
  try {
    for (const direction of CINEMATIC_DIRECTIONS) {
      const dir = mkdtempSync(join(tmpdir(), `cinematic-${direction}-`));
      try {
        const { scene, resultAt } = prepared(dir, film("reveal", direction), false);
        assert.equal(scene.page, "material.html", `${direction} kept a generated wrapper`);
        const options = { width: 320, height: 180, fps: 10, scale: 1 };
        const resultTime = resultAt + 1.1;
        const before = await renderScene(scene, { ...options, at: 0 });
        const after = await renderScene(scene, { ...options, at: resultTime,
          probes: [{ t: resultTime, anchor: { target: '[data-cinematic-target="outcome"]' } }] });
        assert.notEqual(before.shots[0]!.md5, after.shots[0]!.md5, `${direction} left the source material unchanged`);
        const fitted = after.rects[0]!;
        assert.ok(fitted.left >= -1 && fitted.top >= -1 && fitted.left + fitted.width <= 321 && fitted.top + fitted.height <= 181,
          `${direction} cropped its result: ${JSON.stringify(fitted)}`);

        const context = await browser.newContext({ viewport: { width: 320, height: 180 } });
        await context.addInitScript({ content: CLOCK });
        await context.addInitScript({ content: STAGE });
        const page = await context.newPage();
        await page.goto(`file://${join(dir, scene.page)}`);
        assert.equal(page.frames().length, 1, `${direction} retained an iframe`);
        await page.evaluate(s => window.__stage.mount(s), scene);
        await page.evaluate(t => window.__clock.seek(t), resultTime);
        const measured = await page.evaluate(() => {
          const node = document.querySelector('[data-cinematic-target="outcome"]')!;
          const r = node.getBoundingClientRect(), s = window.__stage.rectOf({ target: '[data-cinematic-target="outcome"]' });
          return { dom: { left: r.left, top: r.top, width: r.width, height: r.height }, stage: s };
        });
        for (const key of ["left", "top", "width", "height"] as const) {
          assert.ok(Math.abs(measured.dom[key] - measured.stage[key]) < 1,
            `${direction} disagreed with the source ${key}: ${JSON.stringify(measured)}`);
        }
        await page.evaluate(() => window.__clock.seek(0));
        assert.equal(await page.evaluate(() => document.querySelector('[data-cinematic-target="outcome"]')!.hasAttribute("hidden")), true,
          `${direction} did not restore the source baseline`);
        await context.close();
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  } finally { await browser.close(); }
});

test("direction compositions place the same result into their own working regions", async () => {
  const expected = {
    "product-cinema": { x: 160, y: 90 },
    "kinetic-poster": { x: 160, y: 86.4 },
    "warm-terminal": { x: 118.4, y: 88.2 },
    editorial: { x: 201.6, y: 86.4 },
    technical: { x: 118.4, y: 88.2 },
    pitch: { x: 160, y: 86.4 },
    "vertical-burst": { x: 160, y: 86.4 },
  };
  const widths = new Map<string, number>();
  for (const direction of CINEMATIC_DIRECTIONS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-region-${direction}-`));
    try {
      const { scene, resultAt } = prepared(dir, film("reveal", direction), false);
      writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><body style="margin:0;width:1200px;height:720px;background:#eef">
        <section data-cinematic-target="subject" style="position:absolute;left:100px;top:100px;width:200px;height:100px">Start</section>
        <section data-cinematic-target="outcome" hidden style="position:absolute;left:450px;top:250px;width:300px;height:160px">Result</section></body></html>`);
      const at = resultAt + 1.7;
      const got = await renderScene(scene, { width: 320, height: 180, fps: 10, scale: 1, at,
        probes: [{ t: at, anchor: { target: '[data-cinematic-target="outcome"]' } }] });
      const rect = got.rects[0]!, centre = expected[direction];
      assert.ok(Math.abs(rect.left + rect.width / 2 - centre.x) < 2 && Math.abs(rect.top + rect.height / 2 - centre.y) < 2,
        `${direction} missed its working region: ${JSON.stringify(rect)} vs ${JSON.stringify(centre)}`);
      assert.ok(rect.left >= -1 && rect.top >= -1 && rect.left + rect.width <= 321 && rect.top + rect.height <= 181,
        `${direction} cropped the composed result: ${JSON.stringify(rect)}`);
      widths.set(direction, rect.width);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  assert.notEqual(widths.get("product-cinema"), widths.get("kinetic-poster"), "poster only changed the theme, not the composition");
});

test("a result at the bottom of flowing material stays inside the direction working region", async () => {
  const bottoms = { "product-cinema": 309.6, "kinetic-poster": 280.8, "warm-terminal": 291.6, editorial: 302.4,
    technical: 291.6, pitch: 280.8, "vertical-burst": 280.8 };
  for (const direction of CINEMATIC_DIRECTIONS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-bottom-${direction}-`));
    try {
      const { scene, resultAt } = prepared(dir, film("reveal", direction), false);
      writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><body style="margin:0;min-height:100vh;background:#f4f6f8;font:18px/1.4 sans-serif">
        <main style="width:240px;margin:0 auto;padding-top:28px"><header style="margin-bottom:18px">AGENTIC SCREENCAST · PRODUCTION MATERIAL</header>
        <section data-cinematic-target="subject" role="tab" aria-controls="outcome" style="padding:22px;background:#fff">Один исходный документ. Камера и действие работают с этим реальным элементом.</section>
        <section data-cinematic-target="outcome" id="outcome" hidden style="margin-top:18px;padding:22px;background:#dcf5e8">Результат виден целиком. Никаких вложенных скриншотов и пустых рамок.</section></main></body></html>`);
      const at = resultAt + 1.7;
      const got = await renderScene(scene, { width: 640, height: 360, fps: 10, scale: 1, at,
        probes: [{ t: at, anchor: { target: '[data-cinematic-target="outcome"]' } }] });
      const rect = got.rects[0]!;
      assert.ok(rect.top >= 0 && rect.top + rect.height <= bottoms[direction] + 1,
        `${direction} pushed the result to the frame edge instead of its working region: ${JSON.stringify(rect)}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("a multi-target camera remains visible after its first element retires", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-shared-visibility-"));
  try {
    const current = film("reveal");
    current.voice!.cps = 15;
    current.scenes[0]!.beats = [
      { text: "Контекст", target: "subject" },
      { text: "Действие", target: "subject" },
      { text: "Результат", target: "outcome" },
    ];
    const { scene, resultAt } = prepared(dir, current, false);
    const target = compileCinematicScene(planCinematicFilm(current).scenes[0]!).overlay.camera?.[0]?.target;
    assert.ok(target && target.includes(","), "adjacent short cues did not share a camera");
    const at = resultAt + 0.2;
    const got = await renderScene(scene, { width: 640, height: 360, fps: 10, scale: 1, at,
      unseen: [{ t: at, target }] });
    assert.equal(got.unseen, undefined, "the visible result was hidden by its retired predecessor");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("kinetic motion animates the source text and restores it on completion and reverse seek", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-kinetic-"));
  const browser = await chromium.launch();
  try {
    const current = film("reveal", "technical");
    current.scenes[0]!.beats = [
      { text: "Исходное состояние.", target: "subject" },
      { text: "Результат собирается на глазах.", target: "outcome", motion: "kinetic" },
    ];
    const { scene, resultAt } = prepared(dir, current, false);
    writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><body>
      <section data-cinematic-target="subject" role="tab" aria-controls="outcome">Source</section>
      <section id="outcome" data-cinematic-target="outcome" hidden><small>Evidence</small><b>Visible result</b><p>Readable supporting detail</p></section>
      </body></html>`);
    const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
    await context.addInitScript({ content: CLOCK });
    await context.addInitScript({ content: STAGE });
    const page = await context.newPage();
    await page.goto(`file://${join(dir, scene.page)}`);
    await page.evaluate(s => window.__stage.mount(s), scene);
    await page.evaluate(t => window.__clock.seek(t), resultAt + 0.2);
    assert.ok(await page.locator('[data-cinematic-target="outcome"] .__ku').count(), "the source text did not become kinetic units");
    assert.equal(await page.locator('[data-cinematic-target="outcome"] > small, [data-cinematic-target="outcome"] > b, [data-cinematic-target="outcome"] > p').count(), 3,
      "kinetic flattened the target's nested text blocks");
    await page.evaluate(t => window.__clock.seek(t), resultAt + 2);
    assert.equal(await page.locator('[data-cinematic-target="outcome"] .__ku').count(), 0, "the settled text did not restore its source DOM");
    assert.equal(await page.locator('[data-cinematic-target="outcome"]').textContent(), "EvidenceVisible resultReadable supporting detail");
    assert.equal(await page.locator('[data-cinematic-target="outcome"]').getAttribute("data-kinetic"), null, "the settled text kept the kinetic attribute");
    await page.evaluate(() => window.__clock.seek(0));
    assert.equal(await page.locator('[data-cinematic-target="outcome"]').getAttribute("hidden"), "", "reverse seek did not restore the hidden baseline");
    assert.equal(await page.locator('[data-cinematic-target="outcome"]').getAttribute("data-kinetic"), null, "reverse seek left a mutated target attribute");
    await context.close();
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a full-bleed target background does not block the caption lane", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-full-bleed-lane-"));
  try {
    const current = film("reveal", "pitch");
    current.scenes[0]!.beats[1]!.motion = "inspect";
    const { scene, resultAt } = prepared(dir, current, false);
    writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><body style="margin:0;font:24px sans-serif">
      <section data-cinematic-target="subject">Context</section><main data-cinematic-target="outcome" hidden
      style="position:absolute;inset:0;display:grid;place-items:center;background:#14251e;color:#eef8f1"><h1>Readable result</h1></main></body></html>`);
    Object.assign(scene, { beats: 2, starts: [0, resultAt], spoken: resultAt + 2,
      beatTexts: ["Контекст", "Результат остаётся читаемым"], captionStyle: "subtitle", captionEverywhere: true, captionPos: "top" });
    const at = resultAt + 1;
    const got = await renderScene(scene, { width: 640, height: 360, fps: 10, scale: 1, at,
      probes: [{ t: at, anchor: { target: "#__sub" } }, { t: at, anchor: { target: "h1" } }] });
    const [caption, text] = got.rects;
    assert.ok(caption && text && (caption.left >= text.left + text.width || caption.left + caption.width <= text.left
      || caption.top >= text.top + text.height || caption.top + caption.height <= text.top),
    `caption covers full-bleed content: ${JSON.stringify(got.rects)}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("dense establishing material retreats to free a readable speech lane", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-dense-lane-"));
  try {
    const current: CinematicFilm = { genre: "pitch", voice: { engine: "stub", name: "silent", cps: 13 },
      frame: { width: 1920, height: 1080, fps: 30 }, scenes: cinematicStarter("pitch") };
    mkdirSync(join(dir, "pages"));
    for (const name of ["pitch.html", "starter.css"]) copyFileSync(resolve("templates/pages", name), join(dir, "pages", name));
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(current));
    const pitch = JSON.parse(readFileSync(prepareCinematic(source, { sound: false }).pitchFile, "utf8")) as Pitch;
    const base = pitch.scenes[2]!;
    const planned = planCinematicFilm(current).scenes[2]!;
    const scene = { ...base, __src: dir, duration: base.duration!, beats: base.beats.length,
      starts: planned.beats.map(beat => beat.start), spoken: base.duration!, beatTexts: base.beats.map(beat => beat.text),
      beatMoments: base.beats.map(beat => beat.moment ?? null),
      captionStyle: base.captions?.style, captionEverywhere: true,
      captionPos: base.captionsAt === "auto" ? "bottom" as const : base.captionsAt, subMax: 42 };
    const got = await renderScene(scene, { width: 1920, height: 1080, fps: 30, scale: 1, at: 0,
      probes: [{ t: 0, anchor: { target: "#__sub" } }, { t: 0, anchor: { target: "h1" } }] });
    const [caption, heading] = got.rects;
    assert.ok(caption && heading && (caption.left >= heading.left + heading.width || caption.left + caption.width <= heading.left
      || caption.top >= heading.top + heading.height || caption.top + caption.height <= heading.top),
    `speech covers dense material: ${JSON.stringify(got.rects)}`);
    assert.ok(caption.top >= 32.3 && caption.top + caption.height <= 1047.7,
      `scaled speech escaped the physical safe area: ${JSON.stringify(caption)}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("side speech rewraps to its actual narrow lane instead of clipping wide measurements", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-side-lane-"));
  try {
    const current: CinematicFilm = { genre: "explainer", voice: { engine: "stub", name: "silent", cps: 13 },
      frame: { width: 1920, height: 1080, fps: 30 }, scenes: cinematicStarter("explainer") };
    mkdirSync(join(dir, "pages"));
    for (const name of ["explainer.html", "starter.css"]) copyFileSync(resolve("templates/pages", name), join(dir, "pages", name));
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(current));
    const pitch = JSON.parse(readFileSync(prepareCinematic(source, { sound: false }).pitchFile, "utf8")) as Pitch;
    const base = pitch.scenes[1]!;
    const planned = planCinematicFilm(current).scenes[1]!;
    const resultAt = compileCinematicScene(planned).overlay.actions?.at(-1)?.at ?? 0;
    const scene = { ...base, __src: dir, duration: base.duration!, beats: base.beats.length,
      starts: planned.beats.map(beat => beat.start), spoken: base.duration!, beatTexts: base.beats.map(beat => beat.text),
      beatMoments: base.beats.map(beat => beat.moment ?? null),
      captionStyle: base.captions?.style, captionEverywhere: true,
      captionPos: base.captionsAt === "auto" ? "bottom" as const : base.captionsAt, subMax: 84 };
    const at = resultAt + 1.5;
    const got = await renderScene(scene, { width: 1920, height: 1080, fps: 30, scale: 1, at,
      probes: [{ t: at, anchor: { target: "#__sub" } }] });
    const caption = got.rects[0]!;
    assert.ok((got.captionLines?.lines ?? 0) <= 2, `narrow lane kept wide wrapping: ${JSON.stringify(got.captionLines)}`);
    assert.ok(caption.top >= 32.3 && caption.top + caption.height <= 1047.7,
      `narrow lane clipped speech: ${JSON.stringify(caption)}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("portrait reel keeps its result visible and speech inside the platform zone", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-reel-safe-"));
  try {
    const current: CinematicFilm = { genre: "reel", voice: { engine: "stub", name: "silent", cps: 13 },
      frame: { width: 1080, height: 1920, fps: 30 }, scenes: cinematicStarter("reel") };
    mkdirSync(join(dir, "pages"));
    for (const name of ["reel-hook.html", "starter.css"]) copyFileSync(resolve("templates/pages", name), join(dir, "pages", name));
    const source = join(dir, "film.md");
    writeFileSync(source, filmMarkdown(current));
    const pitch = JSON.parse(readFileSync(prepareCinematic(source, { sound: false }).pitchFile, "utf8")) as Pitch;
    const base = pitch.scenes[0]!;
    const planned = planCinematicFilm(current).scenes[0]!;
    const resultAt = compileCinematicScene(planned).overlay.actions?.at(-1)?.at ?? 0;
    const scene = { ...base, __src: dir, safe: pitch.safe, duration: base.duration!, beats: base.beats.length,
      starts: planned.beats.map(beat => beat.start), spoken: base.duration!, beatTexts: base.beats.map(beat => beat.text),
      beatMoments: base.beats.map(beat => beat.moment ?? null),
      captionStyle: base.captions?.style, captionEverywhere: true,
      captionPos: base.captionsAt === "auto" ? "bottom" as const : base.captionsAt, subMax: 42 };
    const at = resultAt + 0.1;
    const got = await renderScene(scene, { width: 1080, height: 1920, fps: 30, scale: 1, at,
      probes: [{ t: at, anchor: { target: '[data-cinematic-target="product"]' } }, { t: at, anchor: { target: "#__sub" } }] });
    const [product, caption] = got.rects;
    assert.ok(product.top >= 0 && product.top + product.height <= 1920,
      `reel result is outside the frame: ${JSON.stringify(product)}`);
    assert.ok(caption.top >= 169 && caption.top + caption.height <= 1437 && caption.left >= 64 && caption.left + caption.width <= 901,
      `reel speech is outside the platform zone: ${JSON.stringify(caption)}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("active speech, title and card stay in separate safe lanes on landscape and portrait", async () => {
  const configurations: Array<{ name: string; options: Parameters<typeof renderScene>[1]; width: number; height: number }> = [
    { name: "landscape", options: { width: 640, height: 360, fps: 10, scale: 1 }, width: 640, height: 360 },
    { name: "portrait", options: { width: 180, height: 320, fps: 10, scale: 1 }, width: 180, height: 320 },
  ];
  for (const config of configurations) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-text-${config.name}-`));
    try {
      const { scene } = prepared(dir, film("reveal", "editorial"), false);
      const speech = "Длинная русская реплика объясняет результат действия и должна оставаться полностью читаемой на экране.";
      const title = "Понятный результат без наложения текстовых слоёв";
      Object.assign(scene, { beats: 1, starts: [0], spoken: scene.duration, beatTexts: [speech],
        captionStyle: "karaoke", captionEverywhere: true, subMax: 42 });
      scene.overlay = Object.assign({}, scene.overlay, {
        titles: [{ at: 0, text: title, position: "center", hold: scene.duration }],
        cards: [{ at: 0, title: "Отдельная карточка", body: "Её измеренные границы не закрывают речь.", position: "near-focus", hold: scene.duration }] });
      const at = 1.8;
      const anchors = ["#__sub", ".__title", ".__card", '[data-cinematic-target="subject"] > div:first-child'];
      const got = await renderScene(scene, { ...config.options, at,
        probes: anchors.map(target => ({ t: at, anchor: { target } })) });
      const scale = got.opts.scale, cropLeft = got.shots[0]!.x ?? 0;
      const boxes = got.rects.map(r => ({ left: (r.left - cropLeft) * scale, top: r.top * scale, width: r.width * scale, height: r.height * scale }));
      for (const [index, box] of boxes.entries()) {
        assert.ok(box.left >= config.width * 0.02 - 1 && box.top >= config.height * 0.03 - 1
          && box.left + box.width <= config.width * 0.98 + 1 && box.top + box.height <= config.height * 0.97 + 1,
        `${config.name}: ${anchors[index]} escaped its safe area: ${JSON.stringify(box)}`);
        for (let other = 0; other < index; other++) {
          const b = boxes[other]!;
          assert.ok(box.left >= b.left + b.width || box.left + box.width <= b.left
            || box.top >= b.top + b.height || box.top + box.height <= b.top,
          `${config.name}: ${anchors[index]} overlaps ${anchors[other]}: ${JSON.stringify(boxes)}`);
        }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("speech follows the active cinematic target without covering material", async () => {
  for (const direction of CINEMATIC_DIRECTIONS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-caption-${direction}-`));
    try {
      const { scene, resultAt } = prepared(dir, film("reveal", direction), false);
      writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><head><style>
        *{box-sizing:border-box}body{margin:0;min-height:100vh;font:18px/1.4 sans-serif}main{width:240px;margin:0 auto;padding-top:28px}
        header{margin-bottom:18px;font-size:15px}section{padding:22px}[data-cinematic-target="subject"]{display:grid;gap:8px}
        [data-cinematic-target="outcome"]{margin-top:18px}strong{font-size:24px}</style></head><body><main>
        <header>AGENTIC SCREENCAST · PRODUCTION MATERIAL</header>
        <section data-cinematic-target="subject" role="tab" aria-controls="outcome"><strong>Один исходный документ</strong><span>Камера и действие работают с этим реальным элементом.</span></section>
        <section data-cinematic-target="outcome" id="outcome" hidden><strong>Результат виден целиком</strong><span>Никаких вложенных скриншотов и пустых рамок.</span></section></main></body></html>`);
      Object.assign(scene, { beats: 3, starts: [0, scene.duration / 3, scene.duration * 2 / 3], spoken: scene.duration,
        beatTexts: ["Сначала виден весь исходный материал.", "Действие меняет реальный элемент страницы.", "Результат остаётся в кадре и читается."],
        captionStyle: "subtitle", captionEverywhere: true, captionPos: "top", subMax: 42 });
      for (const options of [{ width: 640, height: 360, fps: 10, scale: 1 }, { width: 180, height: 320, fps: 10, scale: 1 }]) {
        for (const at of [scene.duration / 2, resultAt + 0.2, resultAt + 1.5]) {
          const target = at < resultAt ? "subject" : "outcome";
          const selector = `[data-cinematic-target="${target}"]`;
          const got = await renderScene(scene, { ...options, at,
            probes: [{ t: at, anchor: { target: "#__sub" } }, { t: at, anchor: { target: selector } }, { t: at, anchor: { target: "header" } }] });
          const [caption, subject, header] = got.rects;
          for (const [name, material] of [["target", subject], ["header", header]] as const) {
            assert.ok(caption && material && (caption.left >= material.left + material.width || caption.left + caption.width <= material.left
              || caption.top >= material.top + material.height || caption.top + caption.height <= material.top),
            `${direction} ${options.width}x${options.height} at ${at}: speech covers ${name}: ${JSON.stringify(got.rects)}`);
          }
        }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("the opening keeps the complete original material in every direction", async () => {
  for (const direction of CINEMATIC_DIRECTIONS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-intro-${direction}-`));
    try {
      const { scene } = prepared(dir, film("reveal", direction), false);
      writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><head><style>
        *{box-sizing:border-box}body{margin:0;min-height:100vh;font:18px/1.4 sans-serif}main{width:240px;margin:0 auto;padding-top:28px}
        header{margin-bottom:18px;font-size:15px}section{padding:22px}[data-cinematic-target="subject"]{display:grid;gap:8px}
        [data-cinematic-target="outcome"]{margin-top:18px}strong{font-size:24px}</style></head><body><main>
        <header>AGENTIC SCREENCAST · PRODUCTION MATERIAL</header>
        <section data-cinematic-target="subject" role="tab" aria-controls="outcome"><strong>Один исходный документ</strong><span>Камера и действие работают с этим реальным элементом.</span></section>
        <section data-cinematic-target="outcome" id="outcome" hidden><strong>Результат виден целиком</strong><span>Никаких вложенных скриншотов и пустых рамок.</span></section></main></body></html>`);
      const at = 1;
      const got = await renderScene(scene, { width: 640, height: 360, fps: 10, scale: 1, at,
        probes: [{ t: at, anchor: { target: "header" } }] });
      const header = got.rects[0]!;
      assert.ok(header.top >= 28 && header.left >= 0 && header.left + header.width <= 640,
        `${direction} crops or shifts the establishing material: ${JSON.stringify(header)}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test("portrait screen text avoids the material measured by the scene pass", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-reframe-lanes-"));
  try {
    const { scene, resultAt } = prepared(dir, film("reveal", "warm-terminal"), false);
    writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><head><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;font:18px/1.4 sans-serif}main{width:240px;margin:0 auto;padding-top:28px}
      header{margin-bottom:18px;font-size:15px}section{padding:22px}[data-cinematic-target="subject"]{display:grid;gap:8px}
      [data-cinematic-target="outcome"]{margin-top:18px}strong{font-size:24px}</style></head><body><main>
      <header>AGENTIC SCREENCAST · PRODUCTION MATERIAL</header>
      <section data-cinematic-target="subject" role="tab" aria-controls="outcome"><strong>Один исходный документ</strong><span>Камера и действие работают с этим реальным элементом.</span></section>
      <section data-cinematic-target="outcome" id="outcome" hidden><strong>Результат виден целиком</strong><span>Никаких вложенных скриншотов и пустых рамок.</span></section></main></body></html>`);
    Object.assign(scene, { beats: 3, starts: [0, scene.duration / 3, scene.duration * 2 / 3], spoken: scene.duration,
      beatTexts: ["Сначала виден весь исходный материал.", "Действие меняет реальный элемент страницы.", "Результат остаётся в кадре и читается."],
      captionStyle: "subtitle", captionEverywhere: true, captionPos: "top", subMax: 18,
      safe: { top: 170, bottom: 484, left: 65, right: 180 } });
    const output = { width: 1080, height: 1920, fps: 8, scale: 1 }, source = { width: 640, height: 360 }, at = resultAt + 1.5;
    const material = await renderScene({ ...scene, __layerPart: "scene" }, {
      ...reframedPageOptions(output, source), at, material: true, probes: [{ t: at, anchor: { target: "header" } }] });
    const k = output.height / source.height, x = material.shots[0]!.x ?? 0, rawHeader = material.rects[0]!;
    const header = { left: (rawHeader.left - x) * k, top: rawHeader.top * k, width: rawHeader.width * k, height: rawHeader.height * k };
    const materialFrames = material.materialFrames!.map((frame, index) => ({ at: frame.at,
      rects: frame.rects.map(r => ({ left: (r.left - (material.shots[index]?.x ?? 0)) * k,
        top: r.top * k, width: r.width * k, height: r.height * k })) }));
    const screen = await renderScene({ ...scene, overlay: screenOverlay(scene.overlay as Parameters<typeof screenOverlay>[0]), __overlayOnly: true, __layerPart: "screen",
      __materialFrames: materialFrames }, { ...output, at, probes: [{ t: at, anchor: { target: "#__sub" } }] });
    const caption = screen.rects[0]!;
    assert.ok(caption.left >= header.left + header.width || caption.left + caption.width <= header.left
      || caption.top >= header.top + header.height || caption.top + caption.height <= header.top,
    `screen caption covers the measured header: ${JSON.stringify({ caption, header })}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("portrait action keeps the repeated target readable after the overview", async () => {
  for (const direction of CINEMATIC_DIRECTIONS) {
    const dir = mkdtempSync(join(tmpdir(), `cinematic-action-legible-${direction}-`));
    try {
      const current = film("reveal", direction);
      current.frame = { width: 640, height: 360, fps: 8 };
      current.scenes[0]!.beats[1]!.target = "subject";
      const { scene } = prepared(dir, current, false);
      writeFileSync(join(dir, "material.html"), `<!doctype html><html data-sc-page><head><style>
        *{box-sizing:border-box}body{margin:0;min-height:100vh;font:18px/1.4 sans-serif}main{width:240px;margin:0 auto;padding-top:28px}
        header{margin-bottom:18px;font-size:15px}section{padding:22px}[data-cinematic-target="subject"]{display:grid;gap:8px}
        [data-cinematic-target="outcome"]{margin-top:18px}strong{font-size:24px}</style></head><body><main>
        <header>AGENTIC SCREENCAST · PRODUCTION MATERIAL</header>
        <section data-cinematic-target="subject" role="tab" aria-controls="outcome"><strong>Один исходный документ</strong><span>Камера и действие работают с этим реальным элементом.</span></section>
        <section data-cinematic-target="outcome" id="outcome" hidden><strong>Результат виден целиком</strong><span>Никаких вложенных скриншотов и пустых рамок.</span></section></main></body></html>`);
      const actionAt = compileCinematicScene(planCinematicFilm(current).scenes[0]!).overlay.actions![1]!.at, at = actionAt + 1.5;
      const got = await renderScene({ ...scene, __layerPart: "scene" }, {
        ...reframedPageOptions({ width: 1080, height: 1920, fps: 8, scale: 1 }, { width: 640, height: 360 }),
        at, legible: [{ t: at, target: '[data-cinematic-target="subject"]' }] });
      assert.ok((got.legible?.[0]?.px ?? 0) >= 48,
        `${direction} leaves the repeated action target below the portrait reading floor: ${JSON.stringify(got.legible)}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});
