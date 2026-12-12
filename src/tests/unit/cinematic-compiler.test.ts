import assert from "node:assert/strict";
import test from "node:test";
import { CINEMATIC_DIRECTIONS, CINEMATIC_KINDS, CINEMATIC_SEAMS, planCinematicFilm, type CinematicFilm, type CinematicKind } from "../../cinematic.js";
import { compileCinematicScene, compileCinematicTransition } from "../../cinematic-compiler.js";
import { cameraEnd, parseOverlay } from "../../overlay.js";

function film(direction: CinematicFilm["direction"] = "product-cinema", kind: CinematicKind = "reveal"): CinematicFilm {
  return {
    genre: "product-demo",
    direction,
    voice: { engine: "stub", name: "silent", cps: 10 },
    scenes: [{
      id: "scene", kind, material: {
        source: "page.html",
        targets: { subject: { area: [0.2, 0.2, 0.5, 0.4] }, outcome: { area: [0.3, 0.2, 0.5, 0.4] } },
      },
      beats: [{ text: "Начинаем с задачи.", target: "subject" }, { text: "Получаем результат.", target: "outcome" }],
    }],
  };
}

test("directions change staging, camera, light, captions, timing, transitions and sound", () => {
  const compiled = CINEMATIC_DIRECTIONS.map(direction => {
    const current = film(direction);
    current.scenes.push({ ...current.scenes[0]!, id: "next" });
    const timeline = planCinematicFilm(current);
    return { scene: compileCinematicScene(timeline.scenes[0]!), seam: compileCinematicTransition(timeline.seams[0]!) };
  });
  assert.equal(new Set(compiled.map(item => item.scene.theme)).size, CINEMATIC_DIRECTIONS.length);
  assert.equal(compiled.find(item => item.scene.direction === "technical")!.scene.composition, "console");
  assert.equal(compiled.find(item => item.scene.direction === "pitch")!.scene.composition, "poster");
  assert.equal(compiled.find(item => item.scene.direction === "vertical-burst")!.scene.composition, "poster");
  assert.equal(new Set(compiled.map(item => `${item.scene.captions.style}:${item.scene.captions.look}`)).size, 3);
  assert.ok(compiled.every(item => item.scene.captions.position === "auto"));
  assert.ok(compiled.every(item => item.scene.captions.everywhere), "Short opening lines start with the first speech beat");
  assert.equal(new Set(compiled.map(item => item.scene.overlay.camera?.[0]?.scale)).size, CINEMATIC_DIRECTIONS.length);
  assert.equal(new Set(compiled.map(item => item.scene.overlay.ease)).size, 2);
  assert.ok(compiled.find(item => item.scene.direction === "vertical-burst")!.scene.duration
    < compiled.find(item => item.scene.direction === "technical")!.scene.duration);
  assert.ok(compiled.find(item => item.scene.direction === "pitch")!.scene.duration
    < compiled.find(item => item.scene.direction === "editorial")!.scene.duration);
  assert.ok(compiled.find(item => item.scene.direction === "vertical-burst")!.scene.sound.duck
    < compiled.find(item => item.scene.direction === "technical")!.scene.sound.duck);

  assert.deepEqual(compiled.map(item => item.seam.kind), ["zoom", "cut", "push", "dots", "push", "zoom", "whip"]);
  assert.deepEqual(compiled.map(item => item.seam.duration), [0.6, 0, 0.5, 0.8, 0.5, 0.65, 0.45]);
  assert.equal(compiled[2]!.seam.direction, "right");
});

test("motion presets develop the real target without duplicating narration or stacking effects", () => {
  const current = film("technical");
  current.scenes[0]!.beats = [
    { text: "Сначала показываем контекст.", target: "subject" },
    { text: "Собираем собственный текст цели.", target: "subject", motion: "kinetic" },
    { text: "Даём предмету один акцент.", target: "subject", motion: "highlight" },
    { text: "Оставляем результат спокойным.", target: "outcome", motion: "still" },
    { text: "Показываем его деталь крупно.", target: "outcome", motion: "inspect" },
  ];
  const plan = planCinematicFilm(current).scenes[0]!;
  const scene = compileCinematicScene(plan);
  const kinetic = scene.overlay.actions?.find(action => action.kind === "kinetic");
  assert.equal(kinetic?.style, "split");
  assert.equal(kinetic?.at, plan.beats[1]!.start);
  assert.deepEqual(scene.overlay.glints?.map(glint => glint.at), [plan.beats[2]!.start]);
  assert.deepEqual(scene.overlay.camera?.map(camera => camera.at), [plan.beats[4]!.start]);
  assert.equal(scene.overlay.titles, undefined);
  assert.equal(scene.overlay.lower, undefined);
  assert.equal(scene.overlay.boops?.length, 0);
  parseOverlay(JSON.stringify(scene.overlay));

  const quiet = film("technical");
  quiet.scenes[0]!.beats = [{ text: "Спокойный результат.", target: "outcome", motion: "still" }];
  const quietScene = compileCinematicScene(planCinematicFilm(quiet).scenes[0]!);
  assert.equal(quietScene.sound.on, "none");
  assert.equal(quietScene.overlay.camera, undefined);
  assert.equal(quietScene.overlay.glints, undefined);
});

test("semantic seams choose internal transitions and preserve only a genuinely shared object", () => {
  const expected = ["cut", "morph", "mask", "zoom", "whip", "blur"];
  for (const [index, preset] of CINEMATIC_SEAMS.entries()) {
    const current = film();
    current.scenes.push({ ...current.scenes[0]!, id: "next", seam: preset,
      beats: [{ text: "Продолжаем тот же результат.", target: "outcome" }] });
    const seam = compileCinematicTransition(planCinematicFilm(current).seams[0]!);
    assert.equal(seam.kind, expected[index]);
    if (["morph", "mask", "zoom"].includes(seam.kind)) assert.equal(seam.element, '[data-cinematic-target="outcome"]');
  }
  const discontinuous = film();
  discontinuous.scenes.push({ ...discontinuous.scenes[0]!, id: "next", seam: "continuity",
    beats: [{ text: "Другой объект.", target: "subject" }] });
  const seam = compileCinematicTransition(planCinematicFilm(discontinuous).seams[0]!);
  assert.equal(seam.kind, "push");
  assert.equal(seam.element, undefined);
});

test("seams use the actual intro and never require a DOM target from clip material", () => {
  const late = film();
  late.scenes.push({ ...late.scenes[0]!, id: "next", seam: "continuity", beats: [
    { text: "Сначала другой объект.", target: "subject" },
    { text: "Общий объект появится позже.", target: "outcome" },
  ] });
  const lateSeam = compileCinematicTransition(planCinematicFilm(late).seams[0]!);
  assert.equal(lateSeam.kind, "push");
  assert.equal(lateSeam.element, undefined);

  for (const preset of ["continuity", "reveal", "scale"] as const) {
    const clips = film();
    clips.scenes[0]!.material.source = "first.mp4";
    clips.scenes.push({ ...clips.scenes[0]!, id: "next", seam: preset, material: { source: "second.mp4" } });
    const seam = compileCinematicTransition(planCinematicFilm(clips).seams[0]!);
    assert.equal(seam.kind, preset === "continuity" ? "push" : preset === "reveal" ? "mask" : "zoom");
    assert.equal(seam.element, undefined, `${preset} invented a DOM target between clips`);
  }

  const defaultZoom = film();
  defaultZoom.scenes[0]!.material.source = "first.mp4";
  defaultZoom.scenes.push({ ...defaultZoom.scenes[0]!, id: "next", material: { source: "second.mp4" } });
  const zoom = compileCinematicTransition(planCinematicFilm(defaultZoom).seams[0]!);
  assert.equal(zoom.kind, "zoom");
  assert.equal(zoom.element, undefined);

  const incomingClip = film();
  incomingClip.scenes.push({ ...incomingClip.scenes[0]!, id: "next", seam: "reveal", material: { source: "second.mp4" } });
  const aimed = compileCinematicTransition(planCinematicFilm(incomingClip).seams[0]!);
  assert.equal(aimed.kind, "mask");
  assert.equal(aimed.element, '[data-cinematic-target="outcome"]');
});

test("each cinematic kind changes material state through its own operation sequence", () => {
  const sequences = Object.fromEntries(CINEMATIC_KINDS.map(kind => {
    const scene = compileCinematicScene(planCinematicFilm(film("product-cinema", kind)).scenes[0]!);
    assert.equal(scene.overlay.boops?.length, 1);
    return [kind, scene.overlay.actions?.map(action => action.kind)];
  }));
  assert.deepEqual(sequences, {
    reveal: ["class", "open"],
    transformation: ["open"],
    assembly: ["open"],
    proof: ["class", "open"],
    mechanism: ["open"],
    contrast: ["open"],
  });
  const contrast = compileCinematicScene(planCinematicFilm(film("product-cinema", "contrast")).scenes[0]!);
  assert.equal(contrast.overlay.titles, undefined);
  assert.equal(contrast.overlay.marks?.[0]?.kind, "underline");
});

test("compiled events follow measured speech without positional authored anchors", () => {
  const current = film();
  const before = compileCinematicScene(planCinematicFilm(current, { scene: [{ duration: 2 }, { duration: 3 }] }).scenes[0]!);
  const after = compileCinematicScene(planCinematicFilm(current, { scene: [{ duration: 5 }, { duration: 3 }] }).scenes[0]!);

  assert.equal(before.overlay.camera?.[0]?.at, 2);
  assert.equal(after.overlay.camera?.[0]?.at, 5);
  assert.equal(after.overlay.glints?.[0]?.at, 5);
  assert.equal(after.overlay.actions?.[0]?.at, 0);
});

test("a repeated action target keeps its camera and the result starts with its narration", () => {
  const current = film();
  current.scenes[0]!.beats = [
    { text: "Контекст.", target: "subject" },
    { text: "Действие.", target: "subject" },
    { text: "Результат.", target: "outcome" },
  ];
  const plan = planCinematicFilm(current, { scene: [{ duration: 2 }, { duration: 3 }, { duration: 4 }] }).scenes[0]!;
  const scene = compileCinematicScene(plan);

  assert.deepEqual(scene.overlay.camera?.map(cue => cue.at), [2, 5]);
  assert.deepEqual(scene.overlay.camera?.[0]?.area, [0.2, 0.2, 0.5, 0.4]);
  assert.deepEqual(scene.overlay.actions?.map(action => action.at), [0, 2, 5]);
  assert.equal(plan.events.find(event => event.name === "result")!.at, 5);
  assert.equal(plan.beats[2]!.end, 9);
  assert.equal(plan.events.find(event => event.name === "outro")!.at, 9.4);
  const last = scene.overlay.camera!.at(-1)!;
  assert.equal(cameraEnd(last), plan.duration, "the final camera fits the measured scene");
});

test("short measured scenes use only a camera that fits in every direction", () => {
  for (const direction of CINEMATIC_DIRECTIONS) {
    const current = film(direction);
    current.scenes[0]!.beats = [{ text: "Короткий результат.", target: "subject" }];
    const plan = planCinematicFilm(current, { scene: [{ duration: 0.6 }] }).scenes[0]!;
    const scene = compileCinematicScene(plan);
    parseOverlay(JSON.stringify(scene.overlay));
    const last = scene.overlay.camera?.at(-1);
    if (!last) continue;
    assert.equal(cameraEnd(last), plan.duration, `${direction} returns or holds beyond its scene`);
    assert.equal(last.keep, true, `${direction} leaves the result before the closing hold ends`);
  }
});

test("adjacent short semantic cues share one valid camera plan", () => {
  const current = film();
  current.scenes[0]!.beats = [
    { text: "Контекст.", target: "subject" },
    { text: "Действие.", target: "subject" },
    { text: "Результат.", target: "outcome" },
  ];
  const plan = planCinematicFilm(current, { scene: [{ duration: 0.6 }, { duration: 0.6 }, { duration: 0.6 }] }).scenes[0]!;
  const scene = compileCinematicScene(plan);

  assert.equal(scene.overlay.camera?.length, 1);
  assert.equal(scene.overlay.camera[0]!.at, 0.6);
  assert.deepEqual(scene.overlay.camera[0]!.area, [0.2, 0.2, 0.6, 0.4]);
  assert.ok(Math.abs(cameraEnd(scene.overlay.camera[0]!) - plan.duration) < 1e-9);
  assert.deepEqual(scene.overlay.actions?.map(action => action.at), [0, 0.6, 1.2]);
  parseOverlay(JSON.stringify(scene.overlay));
});

test("a distinct result target receives its own camera at the result event", () => {
  const plan = planCinematicFilm(film()).scenes[0]!;
  const scene = compileCinematicScene(plan);
  assert.equal(scene.overlay.camera?.length, 1);
  assert.deepEqual(scene.overlay.camera?.[0]?.area, [0.3, 0.2, 0.5, 0.4]);
  const resultAt = plan.events.find(event => event.name === "result")?.at;
  const first = scene.overlay.camera?.[0];
  assert.ok(first);
  assert.equal(first.keep, true, "the camera holds the result through the closing beat");
  assert.equal(first.at, resultAt);
});

test("clip choreography uses measured regions and never invents an empty anchor", () => {
  const current = film("product-cinema", "proof");
  current.scenes[0]!.material = { source: "take.webm" };
  const missing = compileCinematicScene(planCinematicFilm(current).scenes[0]!);
  assert.equal(missing.overlay.camera, undefined);
  assert.equal(missing.overlay.callouts, undefined);

  current.scenes[0]!.material.targets = {
    subject: { area: [0.1, 0.2, 0.3, 0.4] }, outcome: { area: [0.3, 0.2, 0.5, 0.4] },
  };
  const resolved = compileCinematicScene(planCinematicFilm(current).scenes[0]!);
  assert.deepEqual(resolved.overlay.camera?.[0]?.area, [0.3, 0.2, 0.5, 0.4]);
  assert.equal(resolved.overlay.camera?.[0]?.target, undefined);
});

test("narration stays in captions instead of being duplicated by semantic overlays", () => {
  for (const kind of CINEMATIC_KINDS) {
    const scene = compileCinematicScene(planCinematicFilm(film("product-cinema", kind)).scenes[0]!);
    assert.equal(scene.overlay.lower, undefined, `${kind} repeats the first beat in a lower third`);
    assert.equal(scene.overlay.titles, undefined, `${kind} repeats the last beat in a title`);
    assert.equal(scene.overlay.callouts, undefined, `${kind} repeats the last beat in a callout`);
    assert.ok(scene.overlay.actions?.length, `${kind} still develops the material`);
  }
});

test("an explicit inspection survives short speech and parses at the exact minimum hold", () => {
  const current = film("product-cinema", "proof");
  const scene = current.scenes[0]!;
  scene.effects = false;
  scene.material.source = "take.webm";
  scene.beats = [{ text: "Done.", target: "subject", motion: "inspect" }];
  for (const duration of [0.6, 0.75, 0.9]) {
    const plan = planCinematicFilm(current, { scene: [{ duration }] }).scenes[0]!;
    const parsed = parseOverlay(JSON.stringify(compileCinematicScene(plan).overlay));
    const camera = parsed.camera?.[0];
    assert.ok(camera);
    assert.deepEqual(camera.area, scene.material.targets!.subject!.area);
    assert.ok(camera.scale! > 1);
    assert.ok(Math.abs(cameraEnd(camera) - plan.duration) < 1e-9);
  }
});

test("an inspection wins over automatic framing and reports incompatible explicit targets", () => {
  const current = film();
  const scene = current.scenes[0]!;
  scene.material.targets = { subject: { area: [0.1, 0.1, 0.2, 0.3] } };
  scene.beats = [{ text: "Here", target: "subject", motion: "inspect" }, { text: "Details", target: "buyer" }];
  const run = () => compileCinematicScene(planCinematicFilm(current, { scene: [{duration: 0.6}, {duration: 2}] }).scenes[0]!);
  assert.deepEqual(run().overlay.camera?.[0]?.area, scene.material.targets!.subject!.area);
  scene.beats[1]!.motion = "inspect";
  assert.throws(run, /scene.*inspect.*subject.*buyer/);

  scene.beats.unshift({ text: "Intro", motion: "still" });
  delete scene.beats[1]!.motion;
  const timed = planCinematicFilm(current, { scene: [{duration: 1}, {duration: 0.6}, {duration: 2}] });
  const requested = compileCinematicScene(timed.scenes[0]!).overlay.camera;
  assert.equal(requested?.[0]?.at, 1.6);
  assert.match(requested[0]!.target!, /buyer/);
});

test("a skipped automatic target cannot merge two separate inspections", () => {
  const current = film();
  const scene = current.scenes[0]!;
  scene.beats = [
    { text: "Open", target: "subject", motion: "inspect" },
    { text: "Context", target: "outcome" },
    { text: "Now", target: "outcome", motion: "inspect" },
  ];
  for (const mixed of [false, true]) {
    if (mixed) delete scene.material.targets!.outcome;
    const plan = planCinematicFilm(current, { scene: [{duration: 0.6}, {duration: 1.4}, {duration: 0.6}] }).scenes[0]!;
    const parsed = parseOverlay(JSON.stringify(compileCinematicScene(plan).overlay));
    assert.deepEqual(parsed.camera?.map(move => move.at), [0, 2]);
    assert.deepEqual(parsed.camera?.[0]?.area, scene.material.targets!.subject!.area);
    if (mixed) assert.match(parsed.camera![1]!.target!, /outcome/);
    else assert.deepEqual(parsed.camera?.[1]?.area, scene.material.targets!.outcome!.area);
  }
});
