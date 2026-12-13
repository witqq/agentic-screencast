// Знание в момент решения: `agentic-screencast craft <тема>` отдаёт 3–7 правил базы, нужных сейчас,
// — при выборе вида сцены, приёма или жанра. Длинный документ агент читает один раз в начале и
// теряет при сжатии контекста; короткая выдача по теме приходит тогда, когда решение принимается.
//
// Текст правил не копируется: команда читает заголовок и первый абзац правила из
// docs/film-craft.md, поэтому знание живёт в одном месте. Здесь лежит только то, какие правила
// относятся к теме. Находка `lint` или сборки тоже тема: `craft still-scene` — её правило.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { PRODUCT_ROOT } from "./self-hash.js";
import { RULES } from "./rules.js";
import { msg } from "./msg.js";

const aliases = new Map<string, string>(Object.entries({
  opening: ["как начать", "как начать ролик", "с чего начать", "начало", "вступление", "введение", "преамбула", "контекст", "предпосылки", "с чего начать рассказ", "вводные", "intro", "how to start", "introduction"],
  hook: ["хук", "зацепка", "как заинтересовать"],
  overview: ["обзор", "обзор возможностей", "обзор направлений", "сравнение вариантов", "концепции", "explore options", "compare options"],
  pitch: ["питч", "презентация идеи", "обоснование"],
  coherence: ["связность", "связность повествования", "связность текста", "логика рассказа", "пропущено объяснение", "рваный рассказ", "логические переходы", "missing premise", "flow", "cohesion"],
  language: ["стиль речи", "естественный язык", "формулировки", "закадровая речь", "неестественная речь", "без ведущего", "plain narration"],
  page: ["своя графика","authoring","модель","custom graphic","авторская сцена"],
  story: ["немая афиша", "silent poster", "сюжет", "история", "драматургия", "повествование", "storytelling", "narrative"],
  narration: ["диктор", "озвучка", "речь", "voiceover"],
  "product-demo": ["демонстрация", "показ продукта", "demo", "walkthrough"],
  explainer: ["объяснение", "урок", "lesson"], technical: ["архитектура", "код", "architecture"],
  numbers: ["данные", "числа", "график"], coverage: ["полнота", "все функции"], capacity: ["нагрузка", "производительность"],
  research: ["источники", "исследование"], captions: ["субтитры", "титры", "subtitles"],
  sound: ["звук", "музыка"], camera: ["камера"], vertical: ["вертикальный", "вертикальный ролик"],
  editing: ["монтаж", "стык", "склейка", "монтаж переходов", "смена темы", "переходы между сценами", "переходы между блоками", "edit", "cuts", "montage"],
  rhythm: ["ритм", "темп", "ритм рассказа", "пауза", "паузы", "темп речи", "pacing", "pace", "pause", "pauses"],
  chapter: ["новая глава", "глава", "главы", "начало главы", "открывающая сцена", "chapters", "chapter opening"],
  emphasis: ["акценты", "акцент", "выделить главное", "кульминация", "фокус внимания", "accent", "climax"],
  phrasing: ["интонация", "интонации", "выразительность", "логическое ударение", "подача голоса", "intonation", "prosody", "voice direction"],
  transitions: ["переходы"], landing: ["лендинг"], release: ["релиз"], trailer: ["трейлер"],
}).flatMap(([name, terms]) => terms.map(term => [term, name] as const)));

function topicName(term: string) {
  const key = term.toLowerCase().replaceAll("ё", "е").replace(/[^\p{L}\p{N}-]+/gu, " ").trim();
  return aliases.get(key) ?? (Object.hasOwn(TOPICS, key) ? key : term);
}

/** Search the guides shipped with this CLI. No embedding service or second copy of the knowledge base. */
export function findCraft(phrase: string) {
  const query = phrase.trim().toLowerCase();
  if (!query) throw new Error("Specify a phrase after --find.");
  const root = resolve(PRODUCT_ROOT, "docs");
  const topic = topicName(query);
  const related = Object.hasOwn(TOPICS, topic) ? TOPICS[topic] : [];
  const hits: Array<{ file: string; line: number; heading: string; excerpt: string; rank: number }> = [];
  for (const dir of [root, resolve(root, "research")]) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter(name => name.endsWith(".md") && name !== "RELEASING.md").sort()) {
      const file = resolve(dir, name);
      let heading = name, found = false;
      const lines = readFileSync(file, "utf8").split("\n");
      for (const [index, raw] of lines.entries()) {
        const title = /^#{1,6}\s+(.+)/u.exec(raw)?.[1];
        if (title) { heading = title; found = false; }
        if (found) continue;
        const at = raw.toLowerCase().indexOf(query);
        const number = name === "film-craft.md" && title ? Number(/^(\d+)\./u.exec(title)?.[1]) : NaN;
        const priority = related.indexOf(number);
        if (at === -1 && priority < 0) continue;
        const excerpt = (title ? lines.slice(index + 1, index + 4).join(" ") : raw.slice(Math.max(0, at - 66))).trim().slice(0, 210);
        hits.push({ file, line: index + 1, heading, excerpt, rank: priority >= 0 ? priority - 8 : title ? 0 : name === "atlas.md" ? 2 : 1 });
        found = true;
      }
    }
  }
  return hits.sort((a,b) => a.rank - b.rank).slice(0, 8).map(({rank:_rank, ...hit}) => hit);
}

/** Тема → номера правил film-craft, по порядку важности для решения. */
export const TOPICS: Record<string, number[]> = {
  // виды сцен
  slides: [58, 59, 36, 9, 43],
  page: [13, 43, 9, 58, 60],
  video: [21, 25, 54, 19, 46],
  report: [60, 58, 7, 18, 33],
  trailer: [44, 63, 52, 61, 48],
  // приёмы
  spotlight: [7, 18, 33, 50, 45, 60],
  camera: [7, 45, 50, 33, 60],
  speed: [17, 8, 54, 25],
  freeze: [17, 8, 45],
  captions: [5, 6, 16, 34, 35, 51, 53],
  text: [5, 16, 24, 36, 59],
  cards: [24, 5, 6, 16],
  editing: [52, 3, 9, 61],
  rhythm: [9, 52, 61],
  chapter: [3, 64, 65],
  emphasis: [66, 9, 61],
  phrasing: [4, 61, 44],
  transitions: [52, 3, 61, 48],
  sound: [61, 44, 63],
  vertical: [35, 51, 53, 58, 60],
  capture: [19, 21, 22, 29, 42, 55],
  stills: [37, 57, 31, 14],
  theme: [10, 32, 38, 62],
  numbers: [56, 33, 2],
  capacity: [12, 56, 2],
  coverage: [27, 41, 40],
  // жанры
  "product-demo": [40, 41, 64, 65],
  explainer: [64, 3, 4, 41, 13, 65],
  overview: [64, 3, 2, 65],
  pitch: [49, 4, 56, 40, 65, 2],
  brief: [26, 15, 49, 11],
  audience: [49, 26, 3, 57],
  opening: [64, 3, 49, 65],
  hook: [64, 1, 65],
  coherence: [3, 4, 64, 65],
  language: [4, 44, 49],
  narration: [4, 16, 44, 56],
  handoff: [47, 39, 14, 31, 57],
  debugging: [23, 29, 22, 38, 47],
  material: [30, 43, 42, 28, 2],
  research: [56, 2, 11, 41, 3],
  technical: [3, 18, 33, 56, 60],
  hold: [9, 18, 33, 50],
  landing: [49, 40, 43, 61, 65],
  cinematic: [43, 66, 52, 63, 61],
  reveal: [40, 59, 66],
  transformation: [3, 52, 66],
  assembly: [9, 59, 66],
  proof: [56, 2, 18, 33],
  mechanism: [3, 18, 9, 66],
  contrast: [33, 56, 43, 18],
  reel: [64, 58, 35, 65, 66],
  release: [2, 41, 40, 64, 65],
  story: [1, 2, 4, 40, 41, 64, 65],
};

const routes: Record<string, [decision: string, file?: string, syntax?: string, fullOnly?: boolean]> = {
  story: ["Find the change that gives the whole film a point. Group parallel ideas by what distinguishes them. Let the decisive moment address the opening. See docs/scenario-playbook.md under Shape the whole film. A silent poster can hold a single subject while light or a line of type changes the reading. If time adds nothing, hold the image. Keep the important action legible without speech.", "example/storytelling/story.md", "schema page"],
  editing: ["Decide whether the next shot continues an action or asks the viewer to start again. Keep a landmark or establish the new situation. Inspect script --visual --around id. See docs/directing.md under Edit across a change."],
  rhythm: ["Decide where the viewer needs time. Hold the outgoing result with tail or let the next picture arrive before the voice with speechAt. Compare nearby passages, not a target pause length. See docs/sound.md under Shape a spoken passage."],
  chapter: ["Close the previous thought and give the next one a reason to begin. A scene can orient viewers through action. Use part for navigation. See docs/scenario-playbook.md under Shape the whole film."],
  emphasis: ["Choose the change worth noticing. Keep its reference visible and quiet competing movement, type or music. See docs/directing.md under Edit across a change."],
  phrasing: ["Give the sentence a natural stress and a place to breathe. Keep words that belong together in one recording. Listen across the join before changing the voice. See docs/sound.md under Shape a spoken passage."],
  transitions: ["Establish the relationship before choosing an effect. For story continuity use craft editing. For the timing on either side use craft rhythm.", undefined, "help transitions"],
  opening: ["Start where the audience can follow without the brief. Establish why the next moment matters. See docs/scenario-playbook.md under Write for a listener."],
  hook: ["Choose an image, action, sound or line that earns attention and leads into the story. Keep the context needed to understand it."],
  coherence: ["Read script --speech --audience as a whole. Add --around id for a local edit. Stop before the conclusion. If a different conclusion would fit, restore the premise or keep both options open.", "example/technical-views/cycle-story.md", "help composition", true],
  language: ["In a neutral explanation, lead with the subject. Replace a staged question or a promise to explain with the observation itself. Keep an intentional host or dialogue.", "example/technical-views/interface-boundary-story.md", "help voice", true],
  narration: ["Read the passage without pictures. Clarify a pronoun or supply the missing premise before changing timing. For vocal emphasis use craft phrasing.", "example/technical-views/light/story.md", "help voice", true],
  pitch: ["Is the audience exploring, choosing, backing a proposal or learning a product? Use craft overview for open choices. For a proposal name the commitment, supporting evidence and what would change the recommendation.", "example/idea-video.md", "help slides", true],
  overview: ["Establish what prompted the choice before introducing an option. Keep the original scope and the author’s proposals in view. Explain each option before its example. Say what the evidence changes and why the next option matters. Flag missing evidence to the lead agent. See docs/scenario-playbook.md under Build the argument before the shots."],
  research: ["Keep the source and uncertainty with the claim. Show which observation would reverse the recommendation.", "example/idea-video.md", "help slides", true],
  page: ["When the shape carries the idea, keep a landmark in the page and draw the changing part with renderAt(t, timeline). Use a real take to demonstrate observed behaviour. See docs/directed-scenes.md for the scene clock.", "example/technical-views/guided-story.md", "schema page"],
  "product-demo": ["Show the starting state, action and an observable outcome. Keep unrelated detail still. Label a reconstruction. For measured performance use craft capacity. For an explicitly complete inventory use craft coverage.", "example/live-capture.mjs", "help capture"],
  technical: ["Follow one real input through its owner and receiver. Change just that input to expose the branch.", "example/technical-views/decision-story.md", "schema report"],
  hold: ["Keep the cause and outcome in one view. Use @hold then @with for the full spoken interval.", "example/technical-views/policy-story.md", "schema page"],
  landing: ["Give the page a useful poster and one self-contained action or story beat. Export captions beside chapters.", "example/storytelling/story.md", "help web"],
  report: ["Use a selected Agentic Report composition when its objects already explain the relationship.", "example/directed-compositions/change-event.md", "schema report"],
  camera: ["Establish the wider layout before approaching a detail. Keep the final state readable.", "example/interface-overview/story.md", "help overlay"],
  cinematic: ["Use named subjects when the event, framing and speech need independent timing.", "example/motion/mechanism-data.cinematic.json", "schema cinematic"],
  reveal: ["Uncover the consequence after the subject is recognizable.", "example/motion/masked-reveal.cinematic.json", "schema cinematic"],
  transformation: ["Preserve one landmark across the change.", "example/motion/transformation-continuity.cinematic.json", "schema cinematic"],
  contrast: ["Keep both states on the same scale while their difference appears.", "example/motion/kinetic-typography.cinematic.json", "schema cinematic"],
  mechanism: ["Move only what the operation changes. Keep the owner visible.", "example/motion/mechanism-data.cinematic.json", "schema cinematic"],
  vertical: ["Check the result at phone width, including any player controls.", "example/motion/vertical-reel.cinematic.json", "help vertical"],
};
export function craftRoute(topic: string, full = true): { decision: string; example?: string; syntax?: string } | undefined {
  topic = topicName(topic);
  const route = routes[topic] ?? (["assembly", "proof"].includes(topic) ? routes.cinematic : undefined);
  if (!Array.isArray(route)) return undefined;
  const [decision, file, syntax, fullOnly] = route;
  if (fullOnly && !full) return { decision };
  return { decision, ...(file && { example: resolve(PRODUCT_ROOT, file) }), ...(syntax && { syntax: "agentic-screencast " + syntax }) };
}

export interface CraftRule { rule: string; title: string; text: string; counterexample?: string }

/** Правило film-craft по номеру: заголовок и первый абзац — само правило, без контрпримера. */
function ruleOf(doc: string, n: number): CraftRule {
  const m = new RegExp(`\\n## ${n}\\. ([^\\n]+)\\n\\n([\\s\\S]*?)(?:\\n\\n|$)`, "u").exec(doc);
  if (!m) throw new Error(`film-craft has no rule ${n}`);
  const section = doc.slice(m.index).split(/\n## \d+\. /u)[1] ?? "";
  const counterexample = /\*\*Counter-example\.\*\*\s*([\s\S]+?)(?:\n\n|$)/u.exec(section)?.[1]?.replace(/\s+/gu, " ").trim();
  return { rule: `FC-${n}`, counterexample, title: m[1]!.trim(), text: m[2]!.replace(/\s+/gu, " ").trim() };
}

export function craftTopics(): string[] {
  return [...Object.keys(TOPICS), ...Object.keys(RULES).filter((id) => RULES[id]!.startsWith("FC-"))];
}

/** Правила темы. Неизвестная тема — ошибка с перечнем тем. */
export function craft(topic: string): CraftRule[] {
  topic = topicName(topic);
  const file = resolve(PRODUCT_ROOT, "docs", "film-craft.md");
  if (!existsSync(file)) throw new Error(msg("craft.noDoc", { path: file }));
  const doc = readFileSync(file, "utf8");
  const finding = /^FC-\d+$/u.test(topic) ? topic : Object.hasOwn(RULES, topic) ? RULES[topic] : undefined;
  const numbers = (Object.hasOwn(TOPICS, topic) ? TOPICS[topic] : undefined) ?? (finding?.startsWith("FC-") ? [Number(finding.slice(3))] : undefined);
  if (!numbers) throw new Error(msg("craft.unknown", { topic, topics: Object.keys(TOPICS).join(", ") }));
  return numbers.map((n) => ruleOf(doc, n));
}
