#!/usr/bin/env node
// Машинно читаемое описание входного формата.
//
// Зачем: агенту-потребителю нужно проверить свой файл сценария до сборки,
// а для этого он должен узнать состав полей, не читая разборщик. Печатать
// его человеку мало — нужен формат, который читает программа.
//
// Здесь НЕ пишется заново ничего из того, что решает разбор: ни состав
// полей (`FIELDS`, `COMMON`), ни их обязательность (`REQUIRED`). Второй
// список разошёлся бы с первым молча — этот дефект в продукте уже случался,
// в том числе в первой редакции этого самого файла, где обязательные поля
// были перечислены рукой и разошлись с разбором на собственном примере
// инструмента. Способ против него принят: описание извлекается оттуда,
// где предмет живёт.
//
// Проверяем отдельные элементы parseSource(path).scenes, включая разрешённые стыки.
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";
import { COMMON } from "./source.js";
import { BUILTIN, providerFor, type KindSpec } from "./provider/index.js";
import { BACKGROUNDS } from "./provider/slides/index.js";
import { DEFAULT_SCHEME, SCHEMES, THEME_NAMES } from "./theme.js";
import { LOOKS, GRADES } from "./look.js";
import { DEVICE_KINDS } from "./device.js";
import { LOUPE_PLACES } from "./overlay.js";
import { SPOTLIGHT_KEYS } from "./spotlight.js";
import { msg } from "./msg.js";
import { AIMED, CUT, DIRECTED, DIRECTIONS, KIND_NAMES, MORPH } from "./transition.js";
import { CINEMATIC_MOTIONS } from "./cinematic.js";
import { MARK_REFERENCE } from "./marks.js";
import { eventSchema } from "./events.js";
import { takeSheetSchema } from "./cast.js";

/**
 * Все виды всех поставщиков — поставляемых и объявленных роликом.
 * Ключ — то, что пишут в заголовке сцены: `slides.compare`, `page`.
 * Поставщик с единственным видом, названным как он сам, пишется без точки.
 */
export interface KindEntry { provider: string; kind: string; spec: KindSpec }

export function allKinds(declared: Record<string, string> = {}): KindEntry[] {
  const out: KindEntry[] = [];
  for (const provider of [...Object.keys(BUILTIN), ...Object.keys(declared)]) {
    for (const [kind, spec] of Object.entries(providerFor(provider, declared).kinds())) {
      out.push({ provider, kind, spec });
    }
  }
  return out;
}

/** Имя вида в схеме: то же, что пишут в заголовке сцены. */
const nameOf = (e: KindEntry): string =>
  (e.kind === e.provider ? e.provider : `${e.provider}.${e.kind}`);

export interface JsonSchema {
  $schema: string;
  title: string;
  description: string;
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
  additionalProperties: false;
  allOf: unknown[];
  $defs: Record<string, unknown>;
  /** значения шапки ролика и полей оформления: справка для агента, проверке не подлежит */
  "x-film": Record<string, unknown>;
  /** параметры фокуса и лупы внутри полей `spotlight` и `overlay`: справка, проверке не подлежит */
  "x-attention": Record<string, unknown>;
}

/**
 * Требование обязательности одной группы. Группа из одного поля — обычное
 * `required`; группа из нескольких — «хотя бы одно из», потому что разбор
 * принимает любой из вариантов.
 */
function requiredOf(spec: KindSpec): Record<string, unknown> {
  const groups = spec.required;
  const single = groups.filter((g) => g.length === 1).map((g) => g[0]!);
  const choice = groups.filter((g) => g.length > 1);
  return {
    ...(single.length ? { required: single } : {}),
    ...(choice.length
      ? { allOf: choice.map((g) => ({ anyOf: g.map((f) => ({ required: [f] })) })) }
      : {}),
  };
}

/** Описание объекта `fields` у сцены названного вида. */
function fieldsOf(kind: string, spec: KindSpec): Record<string, unknown> {
  return {
    description: `fields of a ${kind} scene: ${spec.about}`,
    type: "object",
    properties: Object.fromEntries(
      [...spec.fields, ...COMMON].map((f) => [f, {
        type: "string", ...(FIELD_FORMATS[f] ? { description: FIELD_FORMATS[f] } : {}),
        ...(f === "events" ? { contentMediaType:"application/json",
          contentSchema:{type:"array",items:eventSchema} } : {}),
      }]),
    ),
    ...requiredOf(spec),
    additionalProperties: false,
  };
}

/**
 * Схема одной сцены источника.
 *
 * Описывается именно СЦЕНА, а не файл целиком: файл — это проза
 * с размеченными полями, и схемой её не выразить. Проверять по схеме
 * имеет смысл то, что у сцены объявлено: вид, набор полей и реплика.
 *
 * Для каждой разрешённой пары поставщика и вида применяем её схему полей.
 * Совпадение одного только имени вида недостаточно.
 */
export function sceneSchema(declared: Record<string, string> = {}): JsonSchema {
  const entries = allKinds(declared);
  const fraction = {type:"number",minimum:0,maximum:1};
  // This is the resolved join. A written cut omits duration, the parser supplies zero.
  const edge = { readOnly:true, anyOf:[...KIND_NAMES, MORPH, CUT].map(kind => ({
    type:"object", additionalProperties:false,
    required:["kind","duration", ...(kind === MORPH ? ["element"] : [])],
    properties:{
      kind:{const:kind}, duration:kind === CUT ? {const:0} : {type:"number",minimum:0.2,maximum:2},
      sound:{type:"string",pattern:"\\S"}, snap:{const:"music"},
      ...(DIRECTED.includes(kind) ? {direction:{enum:DIRECTIONS}} : {}),
      ...(kind === "dip" ? {color:{type:"string",pattern:"^#[0-9a-fA-F]{6}$"}} : {}),
      ...(kind === MORPH || AIMED.includes(kind) ? {element:{type:"string",pattern:"\\S"}} : {}),
      ...(AIMED.includes(kind) ? {at:{type:"array",items:fraction,minItems:2,maxItems:2}} : {}),
    },
  })) };

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "A scene of an Agentic Screencast scenario",
    description:
      "Structure of one parseSource(path).scenes entry from agentic-screencast/compiler. " +
      "Use motionSchema() for the directed film before projection. Use build --check for field values and combinations.",
    type: "object",
    properties: {
      id: { type: "string", pattern:"^(?!\\.{1,2}$)(?=.*\\S)[^/\\\\\\u0000]+$", description: "the scene's name, also the name of its generated slide" },
      incoming:edge, outgoing:edge,
      joinedIn:{type:"boolean",readOnly:true}, joinedOut:{type:"boolean",readOnly:true},
      __line:{type:"integer",minimum:1,readOnly:true},
      recordUnavailable:{type:"object",readOnly:true,required:["kind","file"],additionalProperties:false,
        properties:{kind:{enum:["video","marks","image","data","file","page"]},file:{type:"string"}}},
      pageInput:{type:"object",readOnly:true,required:["state","data"],additionalProperties:false,
        properties:{state:{type:"string"},data:{type:"object"}}},
      provider: { enum: [...new Set(entries.map((e) => e.provider))],
        description: "the material provider: the part of the scene header before the dot" },
      kind: { enum: [...new Set(entries.map((e) => e.kind))],
        description: "the scene's kind at that provider; together they choose the fields" },
      beats: {
        type: "array",
        description:
          "the beats of narration in order: a paragraph forms one beat unless split by @moment name. Each has its own " +
          "take, length and cache key. Longer events and explicit holds can extend the scene. An empty list is " +
          "allowed only for kinds whose provider declares silentOk. A line starting with ~ in a " +
          "paragraph gives the spoken variant of the beat.",
        items: {
          type: "object",
          properties: {
            text: { type: "string", description: "original display/caption text; pronunciation rules may prepare a different synthesis string" },
            moment: {type:"string",pattern:"^[a-z][a-z0-9-]*$",description:"Scene-local @moment name. Starts a measured narration span, including within a paragraph."},
            focus: { type:"object", additionalProperties:false, required:["target","hold"],
              description:"Same paragraph: @focus target [:: exact expression] or @hold target [:: exact expression]. Report and HTML expose data-scene-target.",
              properties:{target:{type:"string", minLength:1},expression:{type:"string", minLength:1},hold:{type:"boolean"},
                alsoVisible:{type:"array", minItems:1, uniqueItems:true, items:{type:"string",minLength:1},
                  description:"After @hold, @with name [anotherName] [for 1.5s] keeps these other targets in view throughout the beat."},
                minSeconds:{type:"number",exclusiveMinimum:0,description:"Minimum measured length of the joint hold, in seconds."}},
              allOf:[{anyOf:[{not:{required:["alsoVisible"]}}, {properties:{hold:{const:true}}}]},
                {anyOf:[{not:{required:["minSeconds"]}}, {required:["alsoVisible"]}]}] },
            speech: { type: "string", description: "complete explicit spoken variant (~ lines); bypasses pronounce and voice.rules for this beat" },
            target: {type:"string",pattern:"\\S"}, motion:{enum:CINEMATIC_MOTIONS},
            mark: {type:"string",pattern:`^${MARK_REFERENCE}$`},
          },
          required: ["text"],
          additionalProperties: false,
        },
      },
      caption: { type: "string", description: "the scene's whole narration in one line, made from the beats" },
      fields: { type: "object", description: "the scene's fields, which depend on its kind" },
    },
    required: ["id", "provider", "kind", "beats", "caption", "fields"],
    additionalProperties: false,
    // Пара «поставщик плюс вид» выбирает набор полей: одно имя вида
    // у двух поставщиков — обычное дело, и по нему одному поля не выбрать.
    allOf: [{
      anyOf: entries.map(e => ({
        properties: {
          provider:{const:e.provider}, kind:{const:e.kind},
          fields:{ $ref: `#/$defs/${nameOf(e)}` },
          ...(e.provider === "page" ? {} : {pageInput:false}),
          ...(e.provider === "video" ? {} : {joinedIn:false,joinedOut:false}),
          ...(["page","video"].includes(e.provider) ? {} :
            {beats:{items:{properties:{mark:false,target:false,motion:false}}}}),
        },
      })),
    }, {
      // Речь нужна по умолчанию; исключения приходят из того же договора,
      // по которому parseSource допускает молчаливую сцену.
      anyOf: [
        { properties: { beats: { minItems: 1 } } },
        ...entries.filter((e) => e.spec.silentOk).map((e) => ({
          properties: { provider: { const: e.provider }, kind: { const: e.kind },
            ...(e.spec.video ? {} : { fields: { required: ["duration"] } }) },
        })),
      ],
    }],
    $defs: Object.fromEntries(entries.map((e) => [nameOf(e), fieldsOf(nameOf(e), e.spec)])),
    // Шапка ролика в эту схему не входит — она описывает сцену, — но допустимые
    // имена оформления агенту нужны до сборки. Они берутся из тех же списков,
    // по которым разбор отвергает незнакомое имя.
    "x-film": {
      sources: { forms: ["{{include: part.md}}","{{include: words.md#key}}","{{board: words.md#key}}","events: {{takes: cast.json}}"],
        note: "Standalone lines. Mark a passage with <!-- fragment: key --> and <!-- /fragment -->. Check the cast with voices --plan cast.json.",
        takes: takeSheetSchema },
      theme: { names: THEME_NAMES, note: "theme: <name> or {\"preset\":<name>,\"scheme\":\"light\"|\"dark\",\"--var\":…}; agentic-screencast theme --from logo.png builds one from brand colours" },
      scheme: { names: SCHEMES, defaults: DEFAULT_SCHEME, note: "scheme: light | dark in the header picks that scheme of every named theme in the film; without it each theme wears its default scheme; blockbuster has only dark" },
      background: { names: BACKGROUNDS, note: "slide field background, or the theme variable --bg-motion" },
      look: { names: Object.keys(LOOKS), grades: GRADES, note: "look: <name> or {\"grade\",\"grain\",\"vignette\",\"bars\"}" },
      pronounce: { forms: ["ru-latin", "ru-abbr", "scenario-relative JSON file", "inline rules object"], rules: pronunciationSchema(), note: "Explicit beat speech wins, then voice.rules, then film pronounce. Preview without synthesis with speechPlan(parseSource(\"story.md\")) from agentic-screencast/compiler." },
      device: { names: DEVICE_KINDS, note: "device: browser [url] | phone | frame — on video and slides.shot scenes" },
    },
    // Параметры фокуса и лупы лежат внутри строковых полей `spotlight` и `overlay`; их области
    // значений и то, как сборка подгоняет геометрию, агенту нужны до сборки.
    "x-attention": {
      interfaceOverview: {
        note: "Establish the complete application viewport before any detail in every format. Automatic portrait conversion of pages and capture takes fits the opening screen, then blends into the focus path without changing source time; native portrait pages need authored orientation. docs/reference.md gives recipes.",
      },
      spotlight: {
        fields: SPOTLIGHT_KEYS,
        shape: ["rounded", "circle"],
        note: "scale >1 and <=3; without it ×1.65, lowered so the subject with its margin takes at most 0.9 of the frame; a named scale that does not fit is named by lint (area) or the build report's pushes (target); a circle is drawn around the subject's rectangle",
      },
      loupe: {
        fields: ["at", "target", "area", "point", "scale", "size", "hold", "place"],
        place: LOUPE_PLACES,
        note: "scale 1.5–4 (default 2), size 0.08–0.5 of the frame width (default 0.22); the lens grows to hold the whole subject up to 0.6 of the short side, then the scale drops and the build report's loupes (or lint, for an area) names it; the lens stays inside the frame",
      },
    },
  };
}

/**
 * Запись поля в сценарии — для короткой справки `schema <вид>`. Поле без записи здесь — ошибка
 * теста: новое поле не выходит без описания того, как его писать.
 */
export const FIELD_FORMATS: Record<string, string> = {
  events: '[{"id":"arrive","at":1,"duration":0.4},{"id":"reply","at":"@arrive.end","file":"reply.wav","speaker":"Ada","text":"Yes"}] or {{takes: cast.json}} (regular scenes, see docs/staging.md)',
  state: "page state passed to window.screencast.state at load time",
  title: "text", kicker: "text over the title", body: "text", note: "a line under the slide (compare, chain, quote) or the source of its figures (number, counter, chart); other kinds refuse it", cta: "button text", url: "text",
  items: "Title :: text | Title :: text | …  (features: 🚀 Title :: text)",
  values: "1,240 :: label | 98% :: label", value: "300 · label", tags: "a | b | c",
  left: "Heading :: item | item", right: "Heading :: item | item",
  nodes: "A | B (acc) | C (bad)", back: "text of the return arrow", parts: "Label :: quoted text | …",
  at: "moments of the items in order: b2 b3+0.5 4.2s 60%",
  image: "picture.png (beside the scenario)", after: "picture.png — the «after» state", labels: "Before | After",
  split: "0.8 0.2 — divider from, to", panels: "x y w h @ depth | … (fractions; depth 1 nearest)",
  point: "x y (fractions)", push: "1 1.16 — scale from, to", device: "browser [url] | phone | frame",
  data: "file.csv (label,value per line)", type: "bar | line | race (a bar chart race over a CSV «name,period,period,…»)", peak: "max | a row number | a label",
  code: "| then the lines (or file:)", file: "path (code: snippet.ts; video: take.webm)", lines: "3-14", highlight: "5 7-8",
  cps: "characters per second, 5–400 (default: typing fits the scene)", name: "tab name (code) or window title (shell)",
  rows: "1 | 2 — rows of a marquee, the second one running the other way",
  move: "drift | push | still | dolly | pan | orbit3d | handheld", count: "on | off", background: "grid | aurora | waves | particles | bokeh | rays | lamp | meteors | flicker | beams | warp | vortex | none",
  text: "kinetic style of the title [and the body]: fly flap …", enter: "how items enter: rise | left | pop | flip3d | jolt | tilt3d | mask | bounce | …",
  alive: "wiggle | float | jitter | pulse — the items' motion after they enter", glow: "border — a light runs round the cards' borders",
  ease: "standard | emphasized | expressive | spring | bouncy — the curve of every entrance", wave: "start | center | edges | random — the order items come in",
  stagger: "seconds between items, 0.03–1.5",
  pace: "calm | brisk | snap — the scene's tempo: entrances take 1.4×, 0.7× or 0.45× their time",
  swap: "slide | morph — how a {a|b} word in the title changes: rises (default) or flows like a liquid",
  fill: "picture.png — poured into the letters of the title, drifting inside them",
  images: "a.png | b.png | c.png | … — three or more screenshots for the wall",
  map: "globe | flat — a turning globe (default) or a flat map of dots with the same arcs",
  spark: "1 3 2 5 | 4 3 5 — a small line under each counter value, one series per value",
  label: "text", report: "page.md — rebuilt by agentic-report; composition cues use measured bN narration anchors; a composition target fits the complete stage with room for captions (docs/reference.md)", page: "pages/app.html", pageVertical: "pages/app.vertical.html — replaces page in a vertical build (pageVertical.en for English)", target: "CSS selector the scene frames", mustRead: "CSS selector that must be readable",
  focusRoot: "CSS selector for @focus and @hold targets; matches one element and defaults to the camera target",
  focus: "CSS selector @ anchor | …", zoom: "scale, e.g. 1.2", spotFrom: "when the spot starts, or none for an unobstructed view", freezeAt: "playback seconds after edits, or @mark with an optional offset in recording seconds",
  speed: "[{\"from\":1,\"to\":2.5,\"rate\":0.5,\"ramp\":0.3,\"interpolate\":true},{\"at\":4,\"hold\":2}] — clip seconds or @marks  (references/overlay.md); on slides.marquee, points a second, 20–600",
  autoZoom: "true | {\"scale\":1.8,\"hold\":1.2,\"size\":0.36,\"follow\":\"cursor\"}; portrait conversion establishes the full capture before entering the focus path", from: "clip second or @mark where the piece starts",
  to: "clip second or @mark where the piece ends",
  fit: "contain (default: the whole clip, bars of the theme's letterbox colour) or cover [x y]: fill the frame, keep the point x y (shares of the clip, 0.5 0.5 = centre)",
  tail: "seconds after the speech", overlay: "{\"cards\":[…],\"camera\":[…],\"titles\":[…],…}; at is seconds, b2+0.5, b3.end or 40%  (references/overlay.md)",
  duration: "seconds (a silent scene needs it)", part: "name of the part the scene starts", transition: "kind [seconds], cut, dip [seconds] [colour], push|whip [seconds] [left|right|up|down], or {\"kind\",\"duration\",\"sound\",\"snap\",\"element\",\"color\",\"direction\",\"at\"}",
  fade: "none, seconds, or {\"in\":…,\"out\":…}: the fades at the scene's edges (default about 0.3 s each)",
  align: "top | center | bottom | fill: where a slide's content stands by height (references/slides.md)",
  speechAt: "seconds from the scene's start where the narration begins (a hit first, the voice after it)",
  captions: "bottom | top | middle | auto: where this scene's subtitles stand, over captions.position  (references/text.md)",
  flash: "anchors «b2 | 1.5s | m16» or [{\"at\",\"length\",\"strength\"}]: the frame lights up in the theme's flash colour and dies out  (references/overlay.md)",
  shake: "anchors «b2 | 1.5s | m16» or [{\"at\",\"length\",\"strength\"}]: the frame jolts and settles  (references/overlay.md)",
  rgb: "anchors «b2 | 1.5s | m16» or [{\"at\",\"length\",\"strength\"}]: the colour channels split and come back together  (references/overlay.md)",
  music: "stop [anchor] or {\"file\",\"at\",\"from\",\"level\",\"duck\",\"fadeIn\",\"fadeOut\"}: a new bed or a music stop from this scene  (references/sound.md)",
  sfx: '[{"at":"b2","file":"click.wav","gain":-6,"from":0.2,"length":1,"fadeOut":0.2,"duck":12,"duckAll":false}]  Scene seconds, bN or @event.end+0.1 (references/sound.md)',
  spotlight: "selector @ b2 [.. b2.end] | … or JSON with area, card, slow, scale (1: no push-in), ring, dim  (references/overlay.md)",
  theme: "name or {\"preset\":name,\"scheme\":\"light|dark\",\"--var\":value}", stills: "b2+0.3 :: what to check | 80% | @done",
};

/** Запись полей шапки ролика. */
export const FILM_FORMATS: Record<string, string> = {
  page:"default HTML file for page scenes", data:"mapping shared by prose and page scripts", genre:"optional motion starter family", direction:"motion profile", effects:"true or false for motion scenes", sound:"motion music and accents, or false",
  voice: "{\"engine\":\"stub|say|recorded|…\",\"name\":…,\"cps\":15}", tail: "seconds after each scene's speech",
  providers: "{\"name\":\"./provider.js\"}", frame: "{\"width\":1920,\"height\":1080,\"fps\":30,\"scale\":1}",
  encode: "{\"crf\":18,\"preset\":\"medium\",\"pix\":\"yuv420p\",\"audio\":\"192k\"}", theme: "name or {\"preset\":name,\"--var\":value}",
  scheme: "light | dark — the scheme of every named theme in the film (default: each theme's own)",
  pronounce: "ru-latin | ru-abbr | scenario-relative JSON file | {\"say\":{\"CanvasStage\":\"канвас стейдж\"}}", lang: "ru | en | …", captions: "{\"style\":\"bar|subtitle|karaoke|none\",\"everywhere\":true,\"srt\":true,\"size\":1.25,\"look\":\"outline|plate\",\"position\":\"bottom|top|middle|auto\"}",
  pip: "{\"file\":\"me.mp4\",\"corner\":…,\"size\":…,\"from\":…,\"to\":…}", progress: "{\"position\":\"top|bottom\",\"parts\":true,\"label\":\"edge|zone\"}",
  music: "{\"file\":\"bed.mp3\",\"level\":…,\"duck\":…,\"bpm\":…,\"offset\":…}", sfx: "[{\"at\":\"12.5s\"|\"m16\",\"file\":\"hit.wav\"}]", loudness: "LUFS target, -30…-8",
  audio: "false — the film without a sound track", flow: "auto — every seam without its own transition gets a connected one", motionBlur: "true | {\"samples\":6,\"shutter\":0.5}",
  format: "landscape | vertical | square",
  zone: "platform (default: the feed's buttons kept clear, Reels, Shorts, TikTok) | plain (watched outside a feed: even margins)",
  look: "name or {\"grade\",\"grain\",\"vignette\",\"bars\"}", emoji: "{\"dir\":\"emoji\"}",
};

/** Documented pronunciation data; unknown metadata is allowed by rulesOf. */
export function pronunciationSchema(): Record<string, unknown> {
  const pairs = { type: "array", items: { type: "array", prefixItems: [{ type: "string" }, { type: "string" }], minItems: 2, maxItems: 2 } };
  return { type: "object", properties: {
    say: { type: "object", additionalProperties: { type: "string" }, description: "Whole terms/phrases, longest first, Unicode letter/digit boundaries" },
    translit: { ...pairs, description: "Letter substitutions within script matches; use say for domain identifiers" },
    drop: { type: "array", items: { type: "string" }, description: "Regular expressions removed from speech" },
    cleanup: { ...pairs, description: "Regular expression/replacement pairs after other steps" },
    script: { type: "string", description: "Regular expression for transliteration; default [A-Za-z][A-Za-z-]*" },
    order: { type: "array", items: { enum: ["say", "translit", "drop", "cleanup"] }, default: ["say", "translit", "drop", "cleanup"] },
    caseSensitive: { type: "boolean", default: false },
  }, additionalProperties: true };
}

/**
 * Короткая справка по виду: что это, какие поля и как их писать, какие обязательны, какие общие.
 * `film` — поля шапки ролика. Незнакомый вид — ошибка со списком известных.
 */
export function kindBrief(name: string, declared: Record<string, string> = {}): string {
  if (name === "takes") return JSON.stringify(takeSheetSchema, null, 1);
  if (name === "pronounce") return JSON.stringify(pronunciationSchema(), null, 1);
  if (name === "film") {
    return ["film header fields (lines before the first scene):", ...Object.entries(FILM_FORMATS).map(([k, v]) => `  ${k}: ${v}`)].join("\n");
  }
  const entries = allKinds(declared);
  // Вид можно назвать и без поставщика (`parallax`), если имя однозначно.
  const bare = entries.filter((x) => x.kind === name);
  const e = entries.find((x) => nameOf(x) === name || `${x.provider}.${x.kind}` === name) ?? (bare.length === 1 ? bare[0] : undefined);
  if (!e) throw new Error(msg("schema.unknownKind", { name, known: `${entries.map(nameOf).join(", ")}, film` }));
  const required = e.spec.required.map((g) => g.join(" or "));
  const line = (f: string): string => `  ${f}: ${FIELD_FORMATS[f] ?? "text"}`;
  return [`${nameOf(e)} — ${e.spec.about}`,
    ...(required.length ? [`required: ${required.join(", ")}`] : []),
    ...(e.spec.silentOk ? [e.spec.video ? "may be silent" : "may be silent with duration"] : []),
    "fields:", ...e.spec.fields.map(line),
    "fields of every scene:", ...COMMON.map(line),
    "film header: docs/atlas.md",
    "guidance: docs/knowledge.md"].join("\n");
}

// Сравниваются РАЗРЕШЁННЫЕ ПУТИ, а не URL со строкой пути: файловый URL
// процентно кодирован (путь с пробелом не совпадёт никогда), а URL модуля
// уже разрешён по ссылкам, тогда как argv[1] — нет. В обоих случаях блок
// молча не исполняется: команда печатает пустоту с кодом 0.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Объявленные роликом поставщики приходят первым аргументом: без них
  // схема описала бы только поставляемых, а сценарий с посторонним видом
  // выглядел бы негодным.
  const declared = process.argv[2] ? JSON.parse(process.argv[2]) as Record<string, string> : {};
  const kind = process.argv[3];
  if (kind) {
    try { console.log(kindBrief(kind, declared)); } catch (e) { console.error((e as Error).message); process.exit(2); }
  } else console.log(JSON.stringify(sceneSchema(declared), null, 1));
}
