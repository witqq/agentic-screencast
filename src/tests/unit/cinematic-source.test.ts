import { filmMarkdown } from "../../film-markdown.js";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { planCinematicFilm, type CinematicFilm } from "../../cinematic.js";
import { prepareCinematic } from "../../generate.js";
import { animaticActionAt, animaticSceneIds, animaticWindows, selectAnimaticScene } from "../../animatic.js";
import { parseSource, toPitch, type Pitch } from "../../source.js";
import { generate, generateFrom } from "../../generate.js";
import { sceneSourceInputs, fileDigest } from "../../delivery.js";
import { sceneForSegmentKey } from "../../segment-key.js";
import { filmTimeOf } from "../../speed.js";

const film: CinematicFilm = {
  genre: "product-demo",
  direction: "product-cinema",
  voice: { engine: "stub", name: "silent", cps: 10 },
  scenes: ["opening", "answer", "close"].map((id, index) => ({
    id, kind: index === 1 ? "proof" as const : "reveal" as const, material: { source: "page.html" },
    beats: [{ text: `Речь сцены ${id}.`, target: "screen" }],
    ...(index === 1 ? { climax: true } : {}),
    ...(index === 2 ? { direction: "editorial" as const } : {}),
  })),
};

test("cinematic source prepares the ordinary pitch consumed by build and frames", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-source-"));
  try {
    const source = join(dir, "demo.md");
    writeFileSync(source, filmMarkdown(film));
    writeFileSync(join(dir, "page.html"), '<!doctype html><html><body><main data-cinematic-target="screen">Source</main></body></html>');
    const prepared = prepareCinematic(source);
    const pitch = JSON.parse(readFileSync(prepared.pitchFile, "utf8")) as Pitch;

    assert.equal(pitch.scenes.length, 3);
    assert.equal(pitch.scenes[0]!.cinematic, 0);
    assert.equal(pitch.scenes[1]!.overlay?.camera?.[0]?.target, '[data-cinematic-target="screen"]');
    assert.equal(pitch.scenes[1]!.transition?.kind, "zoom");
    assert.equal(pitch.cinematicFilm?.scenes[1]?.climax, true);
    assert.equal(prepared.src.voice?.engine, "stub");
    assert.equal(pitch.scenes[2]!.captions?.position, "auto");
    assert.equal(pitch.scenes[2]!.look, undefined);
    assert.notEqual(pitch.scenes[2]!.captions?.style, pitch.scenes[0]!.captions?.style);
    assert.equal(pitch.scenes[2]!.page, "page.html");
    assert.doesNotMatch(readFileSync(join(dir, pitch.scenes[2]!.page), "utf8"), /<iframe|class="target"/);
    assert.equal(pitch.scenes[0]!.music?.level, -24);
    assert.equal(pitch.scenes[0]!.music?.duck, 16);
    assert.equal(pitch.scenes[1]!.music?.at, "0s");
    assert.notEqual(pitch.scenes[2]!.music?.file, pitch.scenes[0]!.music?.file);
    assert.equal(pitch.scenes[1]!.sfx?.[0]?.at, "b1");
    assert.deepEqual(pitch.scenes[0]!.stills?.map(still => still.note), ["intro", "result"]);
    assert.ok(pitch.scenes[0]!.stills!.every(still => Number(still.at) >= 0.35 && Number(still.at) < pitch.scenes[0]!.duration! - 0.6));
    assert.equal(readFileSync(join(dir, pitch.scenes[0]!.music!.file!), "utf8").slice(0, 4), "RIFF");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("clip material maps semantic events to source marks without authored seconds", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-clip-"));
  try {
    const source = join(dir, "clip.md");
    const current = { ...film, scenes: [{ ...film.scenes[0]!, material: {
      source: "take.webm", marks: { opening: 3, finished: 8 },
      targets: { result: { area: [0.1, 0.1, 0.8, 0.8] as [number, number, number, number] } },
    }, beats: [{ text: "Открытие.", mark: "@opening" }, { text: "Финиш.", mark: "@finished", target: "result" }] }] };
    writeFileSync(source, filmMarkdown(current));
    const pitch = JSON.parse(readFileSync(prepareCinematic(source).pitchFile, "utf8")) as Pitch;
    assert.deepEqual(pitch.scenes[0]!.trim, { from: 3, to: 8.04 });
    const speed = pitch.scenes[0]!.speed;
    assert.ok(speed);
    const resultAt = planCinematicFilm(current).scenes[0]!.events.find(event => event.name === "result")!.at;
    assert.ok(Math.abs(filmTimeOf(speed, 5) - resultAt) < 1e-9);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("matching names do not retime a clip or turn a mark into a visible target", () => {
  const scene = { ...film.scenes[0]!, material: {
    source: "take.webm", marks: { opening: 3, finished: 8 },
    targets: { finished: { area: [0.1, 0.1, 0.8, 0.8] as [number, number, number, number] } },
  }, beats: [{ text: "Финиш.", target: "finished" }, { text: "Продолжение." }] };
  const plan = () => planCinematicFilm({ scenes: [scene] }).scenes[0]!;
  assert.deepEqual(plan().beats.map(beat => beat.clipAt), [null, null]);
  scene.beats[0]!.target = "opening";
  assert.throws(plan, /unknown clip target "opening"/);
});

test("an unknown clip target names the scene and beat instead of dropping its cue", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-target-"));
  try {
    const source = join(dir, "clip.md");
    const current = { ...film, scenes: [{ ...film.scenes[0]!, material: {
      source: "take.webm", marks: { opening: 3 }, targets: { finished: { area: [0.1, 0.1, 0.8, 0.8] as [number, number, number, number] } },
    }, beats: [{ text: "Открытие.", mark: "@opening" }, { text: "Финиш.", target: "finsh" }] }] };
    writeFileSync(source, filmMarkdown(current));
    assert.throws(() => prepareCinematic(source), /scene opening: beat 1: unknown clip target "finsh"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("planning reads independent time and focus from one take without writing, then delivery binds that same sidecar", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-take-"));
  try {
    const source = join(dir, "film.md");
    const sidecar = join(dir, "take.mp4.marks.json");
    execFileSync(createRequire(import.meta.url)("ffmpeg-static"),["-v","error","-nostdin","-f","lavfi","-i","color=size=160x160:d=0.1",join(dir,"take.mp4")]);
    writeFileSync(sidecar, JSON.stringify({
      marks: { open: 1, saved: 4, badge: 2 }, clicks: [], trimmed: 0,
      size: { width: 1000, height: 1000 }, rects: { badge: [0.2, 0.3, 0.1, 0.2] },
    }));
    writeFileSync(source, filmMarkdown({
      frame: { width: 160, height: 100, fps: 25 }, direction: "warm-terminal",
      scenes: [{ id: "demo", kind: "proof", material: { source: "take.mp4" },
        beats: [{ text: "Working", mark: "@open" },
          { text: "Success", moment: "done", mark: "@saved", target: "badge", motion: "highlight" }] }],
    }));
    const before = readdirSync(dir);
    const src = parseSource(source);
    const pitch = toPitch(src);
    assert.deepEqual(readdirSync(dir), before);
    const scene = pitch.scenes[0]!;
    assert.equal(src.voice, null);
    assert.deepEqual(scene.trim, { from: 1, to: 4.04 });
    assert.equal(scene.beats[1]!.moment, "done");
    assert.deepEqual(scene.overlay?.pings?.[0]?.area, [0.2, 0.18, 0.1, 0.32]);
    assert.equal(scene.overlay?.boops, undefined);
    const generated = prepareCinematic(src);
    const ready = JSON.parse(readFileSync(generated.pitchFile, "utf8")) as Pitch;
    assert.equal(ready.scenes[0]!.sfx?.[0]?.at, "b2");
    const inputs = await sceneSourceInputs(src, generated.sourceFiles, { engine: "stub" });
    assert.ok(inputs.some(input => input.path === "take.mp4"));
    const digest = await fileDigest(sidecar);
    assert.ok(inputs.some(input => input.path === "take.mp4.marks.json" && input.digest === digest));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a silent pause on a take mark needs neither a dummy beat nor the other scenes' footage", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-pause-"));
  try {
    const source = join(dir, "film.md");
    writeFileSync(join(dir, "missing.mp4.marks.json"), "{bad");
    writeFileSync(source, filmMarkdown({
      zone: "plain", frame: { width: 1080, height: 1920, fps: 25 },
      captions: { style: "none", srt: true }, effects: false, audio: false,
      scenes: [
        { id: "later", kind: "proof", material: { source: "missing.mp4" }, beats: [{ text: "Wait", mark: "@missing" }] },
        { id: "pause", kind: "proof", material: { source: "clip.mp4", marks: { stop: 3 } },
          freezeAt: "@stop", beats: [], duration: 1.5, look: "mono" },
      ],
    }));
    const generated = generateFrom(source, { exceptScene: "later" });
    const pitch = JSON.parse(readFileSync(generated.pitchFile, "utf8")) as Pitch;
    assert.deepEqual(generated.src.scenes.map(s => s.id), ["later", "pause"]);
    assert.deepEqual(pitch.cinematicFilm!.scenes.map(s => s.id), ["pause"]);
    const scene = pitch.scenes[0]!;
    assert.equal(scene.cinematic, 0);
    assert.equal(scene.duration, 1.5);
    assert.deepEqual(scene.beats, []);
    assert.equal(scene.freezeAt, 3);
    assert.equal(scene.look?.grade, "mono");
    assert.equal(scene.transition, undefined);
    assert.equal(scene.overlay, undefined);
    assert.equal(scene.music, undefined);
    assert.equal(scene.captions?.style, "none");
    assert.equal(pitch.captions?.srt, true);
    assert.equal(pitch.audio, false);
    assert.deepEqual(pitch.safe, { top: 96, bottom: 128, left: 65, right: 65 });
    assert.equal(pitch.feed, undefined);
    assert.ok(!readdirSync(dir).includes(".agentic-screencast"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a quiet scene stops preceding music while explicit motion survives disabled defaults", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-quiet-"));
  try {
    const file = join(dir, "film.md");
    writeFileSync(file, filmMarkdown({
      ...film, effects: false, sound: { music: "room", level: -30, accent: false },
      scenes: [film.scenes[0], { ...film.scenes[1], sound: false, captions: { position: "top" },
        beats: [{ text: "Читайте здесь.", target: "answer", motion: "highlight" }] }],
    }));
    const pitch = JSON.parse(readFileSync(prepareCinematic(file).pitchFile, "utf8")) as Pitch;
    const [opening, quiet] = pitch.scenes;
    assert.equal(opening.music?.level, -30);
    assert.equal(opening.sfx, undefined);
    assert.equal(opening.overlay, undefined);
    assert.equal(quiet.transition?.kind, "cut");
    assert.equal(quiet.music?.stop, true);
    assert.equal(quiet.sfx, undefined);
    assert.equal(quiet.captionsAt, "top");
    assert.equal(quiet.overlay?.glints?.[0]?.target, '[data-cinematic-target="answer"]');
    assert.equal(quiet.overlay?.camera, undefined);
    assert.equal(quiet.overlay?.actions, undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("editing another scene preserves the first scene and its music identity", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-sound-key-"));
  try {
    const source = join(dir, "demo.md");
    writeFileSync(source, filmMarkdown(film));
    const before = JSON.parse(readFileSync(prepareCinematic(source).pitchFile, "utf8")) as Pitch;
    const changed = structuredClone(film);
    changed.scenes[1]!.beats[0]!.text += " Ещё одна фраза.";
    writeFileSync(source, filmMarkdown(changed));
    const after = JSON.parse(readFileSync(prepareCinematic(source).pitchFile, "utf8")) as Pitch;
    assert.deepEqual(sceneForSegmentKey({ ...before.scenes[0]! }), sceneForSegmentKey({ ...after.scenes[0]! }));
    assert.equal(before.scenes[0]!.music?.file, after.scenes[0]!.music?.file);
    assert.notDeepEqual(sceneForSegmentKey({ ...before.scenes[1]! }), sceneForSegmentKey({ ...after.scenes[1]! }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("animatic chooses the explicit climax and keeps both existing neighbours", () => {
  assert.equal(selectAnimaticScene(film), "answer");
  assert.deepEqual(animaticSceneIds(film, "answer"), ["opening", "answer", "close"]);
  assert.deepEqual(animaticSceneIds(film, "opening"), ["opening", "answer"]);
  assert.deepEqual(animaticSceneIds(film, "close"), ["answer", "close"]);
  assert.equal(selectAnimaticScene(film, "close"), "close");
  assert.throws(() => selectAnimaticScene(film, "missing"), /unknown cinematic scene/);
});

test("animatic windows include both seams and the semantic action in six seconds", () => {
  const windows = animaticWindows({ duration: 20, incoming: 3, action: 8, outgoing: 12 });
  assert.deepEqual(windows.map(window => window.role), ["incoming", "action", "outgoing"]);
  assert.equal(windows.reduce((sum, window) => sum + window.to - window.from, 0), 6);
  assert.equal(windows[0]!.from, 2.25);
  assert.equal(windows[2]!.to, 12.75);

  assert.equal(animaticWindows({ duration: 12, action: 6 })
    .reduce((sum, window) => sum + window.to - window.from, 0), 6);

  const overlapping = animaticWindows({ duration: 4.8, incoming: 1.5, action: 2.682, fps: 10 });
  assert.deepEqual(overlapping.map(({ from, to }) => [from, to]), [[0.5, 4.8]]);
});

test("the animatic shows the first semantic action even after two long introductory beats", () => {
  const story = structuredClone(film);
  story.scenes[1]!.beats = [{ text: "One" }, { text: "Two" }, { text: "Three", target: "screen" }];
  const measured = [5, 5, 2].map(measuredDuration => ({ scene: "answer", measuredDuration }));
  assert.equal(animaticActionAt(story, "answer", 3, measured), 13);
  story.scenes[1]!.beats = [];
  story.scenes[1]!.duration = 12;
  assert.equal(animaticActionAt(story, "answer", 3, []), 9);
});

test("building one scene preserves both joins and the complete film's segment key", () => {
  const dir = mkdtempSync(join(tmpdir(), "cinematic-joins-"));
  try {
    const source = join(dir, "film.md");
    const story = structuredClone(film);
    story.scenes[1]!.direction = "technical";
    story.scenes[1]!.sound = false;
    story.scenes[2]!.seam = "dissolve";
    story.captions = { position: "bottom" };
    writeFileSync(source, filmMarkdown(story));
    writeFileSync(join(dir, "page.html"), '<html data-sc-page><main data-cinematic-target="screen">Screen</main></html>');
    const entry = resolve("dist/agentic-screencast.js");
    const keys = (...args: string[]) => JSON.parse(execFileSync(process.execPath,
      [entry, "build","--details", "--source", source, "--keys-only", ...args], { cwd: dir, encoding: "utf8",
        env: { ...process.env, AGENTIC_SCREENCAST_HOME: join(dir, "home") } })).keys;
    const full = keys();
    const selected = keys("--only", "answer");
    assert.equal(selected.length, 1);
    assert.equal(selected[0].duration, full[1].duration);
    assert.equal(selected[0].key, full[1].key);

    const mixed = filmMarkdown(story).replace("## close", "## middle · page\npage: page.html\ntransition: push 0.6 left\n\nAnother page.\n\n## close").replace("seam: dissolve\n","");
    writeFileSync(source,mixed);
    const all = keys();
    const just = keys("--only","answer");
    assert.equal(just[0].duration, all[1].duration);
    assert.equal(just[0].key, all[1].key);
    assert.equal(keys("--only","middle")[0].key,all[2].key);
    writeFileSync(source,mixed.replace("# Film","# Film\nflow: auto"));
    const auto = keys();
    assert.equal(keys("--only","close")[0].key,auto[3].key);
    assert.equal(keys("--only","middle")[0].key,auto[2].key);
    writeFileSync(source,mixed.replace("## middle", "## before · page\npage: page.html\n\nBefore.\n\n## middle"));
    const pair = keys();
    for (const [i,id] of ["before","middle"].entries()) {
      const row = keys("--only",id)[0];
      assert.equal(row.key,pair[2+i].key);
      assert.equal(row.duration,pair[2+i].duration);
    }
    writeFileSync(source,filmMarkdown(story));

    // Omission changes which files are loaded, without connecting formerly disjoint scenes.
    const original = toPitch(parseSource(source));
    story.scenes[1]!.material.source = "missing.mp4";
    writeFileSync(join(dir, "missing.mp4.marks.json"), "{bad");
    writeFileSync(source, filmMarkdown(story));
    for (const result of [generateFrom(source, { exceptScene: "answer" }),
      generate(parseSource(source, { recording: true }), { recording: true })]) {
      const pitch = JSON.parse(readFileSync(result.pitchFile, "utf8")) as Pitch;
      assert.deepEqual(pitch.scenes.map(s => s.id), ["opening", "close"]);
      assert.equal(pitch.scenes[1]!.transition, undefined);
      for (const [i, selected] of pitch.scenes.entries()) {
        const whole = original.scenes[i * 2]!;
        assert.deepEqual(selected.effects.fade, whole.effects.fade);
        assert.deepEqual(selected.stills, whole.stills);
        assert.equal(selected.duration, whole.duration);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("segment keys exclude global time nested in render snapshots", () => {
  const scene = { id: "answer", cinematic: 2, __at: 12, __render: { __at: 12 }, __layer: { __at: 12 }, stills: [{ at: 2 }] };
  const keyScene = sceneForSegmentKey(scene);
  assert.equal(keyScene.__at, undefined);
  assert.equal(keyScene.__render, undefined);
  assert.equal(keyScene.__layer, undefined);
  assert.equal(keyScene.cinematic, undefined);
  assert.equal(keyScene.stills, undefined);
  assert.equal(keyScene.id, "answer");
});
