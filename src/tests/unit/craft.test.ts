// `craft <тема>` отдаёт правила базы для решения: номер, заголовок и формулировку из самого
// docs/film-craft.md. Каждая тема разрешается в существующие правила, находка — в своё правило,
// неизвестная тема — ошибка с перечнем тем.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { craft, craftRoute, TOPICS, craftTopics, findCraft } from "../../craft.js";
import { RULES } from "../../rules.js";

test("search reaches the shipped measurement notes and returns an openable passage", () => {
  const hit = findCraft("Cyrillic coverage").find(item => item.file.endsWith("fonts.md"));
  assert.ok(hit);
  assert.match(readFileSync(hit.file,"utf8").split("\n")[hit.line-1]!, /Cyrillic coverage/iu);
});

test("editorial topics lead to the relevant passage without borrowing a slide example", () => {
  assert.deepEqual(craft("Как начать ролик?"), craft("opening"));
  assert.deepEqual(craft("обзор направлений"), craft("overview"));
  assert.ok(craftRoute("compare options")?.decision);
  assert.equal(craftRoute("обзор")?.example, undefined);
  assert.equal(findCraft("вступление")[0]?.heading, "64. " + craft("FC-64")[0].title);
  assert.deepEqual(craftRoute("питч", false), {decision: craftRoute("pitch")?.decision});
  assert.match(craftRoute("pitch")?.example ?? "", /idea-video\.md$/u);
  assert.equal(craftRoute("pitch")?.syntax, "agentic-screencast help slides");
  assert.ok(craft("product-demo").every(item => !["FC-12","FC-27"].includes(item.rule)));
});

test("each published directing rule has a decision or a finding, and an individual lookup", () => {
  const doc = readFileSync(new URL("../../../docs/film-craft.md", import.meta.url), "utf8");
  const reachable = new Set(craftTopics().flatMap(topic => craft(topic).map(item => item.rule)));
  for (const match of doc.matchAll(/^## (\d+)\. (.+)$/gmu)) {
    const id = "FC-" + match[1];
    assert.ok(reachable.has(id), id);
    assert.equal(craft(id)[0]?.title, match[2]);
  }
  assert.match(craft("FC-4")[0]?.counterexample ?? "", /labels/iu);
});

test("every craft topic gives 3–7 film-craft rules with a title and a statement", () => {
  for (const topic of Object.keys(TOPICS)) {
    const rules = craft(topic);
    assert.ok(rules.length >= 3 && rules.length <= 7, `${topic}: ${rules.length}`);
    for (const r of rules) {
      assert.match(r.rule, /^FC-\d+$/u);
      assert.ok(r.title.length > 5 && r.text.length > 40, `${topic} ${r.rule}: ${r.title} / ${r.text.slice(0, 40)}`);
      assert.ok(!r.text.startsWith("**Counter-example"), `${topic} ${r.rule} takes the rule, not its counter-example`);
    }
  }
  for (const t of ["spotlight", "vertical", "trailer"]) assert.ok(craft(t).length >= 3, t);
});

test("a finding's id gives its own rule, and an unknown topic is an error naming the topics", () => {
  assert.deepEqual(craft("still-scene").map((r) => r.rule), [RULES["still-scene"]]);
  assert.throws(() => craft("nope"), /spotlight/u);
});
