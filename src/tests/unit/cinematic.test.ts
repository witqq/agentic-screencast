import assert from "node:assert/strict";
import test from "node:test";
import { cinematicEvent, planCinematicFilm, type CinematicFilm } from "../../cinematic.js";

const film = (): CinematicFilm => ({
  genre: "product-demo",
  direction: "product-cinema",
  voice: { engine: "stub", name: "silent", cps: 10 },
  scenes: [
    {
      id: "s1",
      kind: "reveal",
      direction: "product-cinema",
      material: {
        source: "execution.webm",
        marks: { "full-execution": 0, "validated-answer": 2.5, "next-step": 6, settle: 8 },
        targets: {
          "full-execution": { area: [0, 0, 1, 1] },
          "next-step": { area: [0.2, 0.3, 0.1, 0.1] },
        },
      },
      beats: [{ text: "Первый ответ.", target: "full-execution", mark: "@full-execution" },
        { text: "Следующий шаг.", target: "next-step", mark: "@next-step" }],
    },
    {
      id: "s2",
      kind: "proof",
      direction: "product-cinema",
      material: { source: "result.webm" },
      beats: [{ text: "Результат.", target: "result" }],
    },
  ],
});

test("adding a phrase changes only the target plan and subsequent timeline positions", () => {
  const original = film();
  const before = planCinematicFilm(original, { s1: [{ duration: 4 }, { duration: 4 }] });
  const beforeS2 = before.scenes[1]!;
  const beforeInput = JSON.stringify(original);
  original.scenes[0]!.beats.push({ text: "Сохранённое состояние." });
  const after = planCinematicFilm(original, { s1: [{ duration: 4 }, { duration: 4 }, { duration: 3 }] });

  assert.equal(JSON.stringify(original.scenes[1]), JSON.stringify(film().scenes[1]));
  assert.notEqual(after.scenes[0]!.key, before.scenes[0]!.key);
  assert.equal(after.scenes[1]!.key, beforeS2.key);
  assert.equal(after.scenes[1]!.beats[0]!.start, beforeS2.beats[0]!.start);
  assert.equal(after.scenes[1]!.events[0]!.at, beforeS2.events[0]!.at);
  assert.ok(after.scenes[1]!.start > beforeS2.start);
  assert.equal(after.scenes[0]!.events.find(event => event.name === "outro")!.at, 11.75);
  assert.equal(after.scenes[1]!.start, 11.15, "the join starts after the last spoken word");
  assert.equal(after.seams[0]!.from, "s1");
  assert.equal(beforeInput, JSON.stringify(film()));
});

test("the action preview role resolves the result when a scene has only opening and result", () => {
  const plan = planCinematicFilm(film(), { s1: [{ duration: 4 }, { duration: 4 }] }).scenes[0]!;
  assert.equal(cinematicEvent(plan, "action")?.at, 4);
  assert.equal(cinematicEvent(plan, "action")?.target, "next-step");
});

test("voice timing moves semantic events without changing other scenes or their keys", () => {
  const current = film();
  const before = planCinematicFilm(current, { s1: [{ duration: 4 }, { duration: 4 }] });
  const after = planCinematicFilm(current, { s1: [{ duration: 7 }, { duration: 4 }] });
  const result = after.scenes[0]!.events.find(event => event.name === "result")!;

  assert.equal(result.at, 7);
  assert.notEqual(after.scenes[0]!.key, before.scenes[0]!.key);
  assert.notEqual(after.seams[0]!.key, before.seams[0]!.key);
  assert.equal(after.scenes[1]!.key, before.scenes[1]!.key);
  assert.equal(after.scenes[1]!.beats[0]!.start, before.scenes[1]!.beats[0]!.start);

  current.voice = { engine: "say", name: "Milena", cps: 5 };
  const revoiced = planCinematicFilm(current);
  assert.notEqual(revoiced.scenes[0]!.key, before.scenes[0]!.key);
  assert.equal(revoiced.scenes[0]!.events.find(event => event.name === "result")!.at,
    revoiced.scenes[0]!.beats[0]!.end);
  assert.deepEqual(planCinematicFilm(current), revoiced);
});

test("direction changes affect only the selected scene and its seams", () => {
  const current = film();
  const before = planCinematicFilm(current);
  current.scenes[0]!.direction = "kinetic-poster";
  const after = planCinematicFilm(current);

  assert.equal(after.scenes[0]!.direction, "kinetic-poster");
  assert.notEqual(after.scenes[0]!.key, before.scenes[0]!.key);
  assert.equal(after.scenes[1]!.key, before.scenes[1]!.key);
  assert.equal(after.seams[0]!.kind, "cut");
  assert.equal(after.seams[0]!.overlap, 0);

  delete current.scenes[0]!.direction;
  current.direction = "editorial";
  const inherited = planCinematicFilm(current);
  assert.equal(inherited.scenes[0]!.direction, "editorial");
  assert.equal(inherited.scenes[0]!.tail, 0.8 + 0.15);
});

test("deleting a scene and changing a seam do not rewrite the remaining scenes", () => {
  const current = film();
  current.scenes.push({
    id: "s3",
    kind: "contrast",
    direction: "editorial",
    material: { source: "comparison.webm" },
    beats: [{ text: "Сравнение.", target: "comparison" }],
  });
  const before = planCinematicFilm(current);
  const s1Key = before.scenes[0]!.key;
  const s3Key = before.scenes[2]!.key;
  current.scenes.splice(1, 1);
  const after = planCinematicFilm(current);

  assert.equal(after.scenes[0]!.id, "s1");
  assert.equal(after.scenes[0]!.start, 0);
  assert.equal(after.scenes[0]!.key, s1Key);
  assert.equal(after.scenes[1]!.key, s3Key);
  assert.deepEqual(after.seams.map(({ from, to }) => ({ from, to })), [{ from: "s1", to: "s3" }]);
  assert.ok(after.seams.every(seam => seam.from !== "s2" && seam.to !== "s2"));
  assert.notEqual(after.seams[0]!.key, before.seams[0]!.key);

  current.scenes[0]!.direction = "kinetic-poster";
  const changed = planCinematicFilm(current);
  assert.equal(changed.seams[0]!.kind, "cut");
  assert.notEqual(changed.scenes[0]!.key, s1Key);
  assert.equal(changed.scenes[1]!.key, s3Key);
});

test("replacing a take preserves semantic event targets and other scene keys", () => {
  const current = film();
  const before = planCinematicFilm(current);
  current.scenes[0]!.material = {
    ...current.scenes[0]!.material,
    source: "new-execution.webm",
    marks: { "full-execution": 1, "validated-answer": 4, "next-step": 7, settle: 9 },
  };
  const after = planCinematicFilm(current);

  assert.equal(after.scenes[0]!.material.source, "new-execution.webm");
  assert.notEqual(after.scenes[0]!.key, before.scenes[0]!.key);
  assert.deepEqual(after.scenes[0]!.events.map(({ target, at }) => ({ target, at })),
    before.scenes[0]!.events.map(({ target, at }) => ({ target, at })));
  assert.equal(after.scenes[0]!.events.find(event => event.name === "result")!.clipAt, 7);
  assert.equal(after.scenes[0]!.events.find(event => event.name === "result")!.at,
    after.scenes[0]!.beats[1]!.start);
  assert.equal(after.scenes[1]!.key, before.scenes[1]!.key);
});
