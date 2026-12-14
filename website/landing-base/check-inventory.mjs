// Сверка инвентаря с самим инструментом: каждый вид сцены, каждое поле сцены и шапки, каждая
// команда и каждое правило lint названы в features.md и features.ru.md. Запуск из корня
// репозитория после npm run build: node website/landing-base/check-inventory.mjs
import { sceneSchema } from "../../dist/compiler.js";
import { FILM_FIELDS } from "../../dist/source.js";
import { atlasCatalog } from "../../dist/atlas.js";
import { RULES } from "../../dist/rules.js";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const schema = sceneSchema();
const kinds = Object.keys(schema.$defs);
const sceneFields = [...new Set(kinds.flatMap((k) => Object.keys(schema.$defs[k].properties ?? {})))];
const filmFields = FILM_FIELDS;
const {commands} = atlasCatalog();
const rules = Object.keys(RULES);

let failed = 0;
for (const file of ["features.md", "features.ru.md"]) {
  const text = readFileSync(resolve(here, file), "utf8");
  // Имя считается названным, только если оно стоит внутри одного фрагмента кода `…`.
  const spans = text.split("`").filter((_, i) => i % 2 === 1);
  const has = (name) => spans.some((c) => new RegExp(`(^|[^\\w.-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`).test(c));
  const missing = [
    ...kinds.filter((k) => !has(k)).map((k) => `kind ${k}`),
    ...sceneFields.filter((f) => !has(f)).map((f) => `scene field ${f}`),
    ...filmFields.filter((f) => !has(f)).map((f) => `film field ${f}`),
    ...commands.filter((c) => !has(c)).map((c) => `command ${c}`),
    ...rules.filter((r) => !text.includes(r)).map((r) => `lint rule ${r}`),
  ];
  if (missing.length) { failed++; console.log(`${file}: missing ${missing.join(", ")}`); }
  else console.log(`${file}: ${kinds.length} kinds, ${sceneFields.length} scene fields, ${filmFields.length} film fields, ${commands.length} commands, ${rules.length} lint rules — all named`);
}
process.exit(failed ? 1 : 0);
