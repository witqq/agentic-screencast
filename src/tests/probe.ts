/** Exercise non-public diagnostics in isolated fixture projects. Not part of the npm package. */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { preparedScenes } from "../preparation.js";
import { visualScript } from "../visual-script.js";
import { verifyDelivery } from "../delivery.js";
import { parseSource, toScript } from "../source.js";
import { generate as generateSlides } from "../generate.js";
import type {Source, SourceReadOptions} from "../source.js";
import { builtinPaths } from "../voice/builtin.js";
import { msg, useLang } from "../msg.js";
import { cinematicJsonSchema } from "../cinematic-schema.js";
import { handover } from "../handover.js";
import { audienceParagraphs, speechPlan } from "../speech-plan.js";
import { readBuildFlag, readVoiceOverride, unsupportedVoiceOption, prepareBuildSpeech, resolveBuildVoice, selectBuildScenes } from "../build-options.js";
import { narrationMode } from "../narration.js";
const HERE = resolve(dirname(fileURLToPath(import.meta.url)),"..");
const args = process.argv.slice(2);
const call = (file:string,params:string[]) => {
  const r = spawnSync(process.execPath,[resolve(HERE,file),...params],{stdio:"inherit"});
  process.exit(r.status ?? 1);
};
const cmd = args[0];

if (!cmd || !["slides","script","scenes","schema","delivery","handover","lint","paths","order","check","code-fragment","check-code-page"].includes(cmd))
  { await import("../agentic-screencast.js"); process.exitCode ??= 0; } else {
const rest = args.slice(1);
{
  const i = rest.indexOf("--lang");
  if (i >= 0) {
    if (!rest[i + 1] || rest[i + 1]!.startsWith("-")) { console.error(msg("cli.langMissing")); process.exit(2); }
    process.env.AGENTIC_SCREENCAST_FILM_LANG = rest[i + 1];
    process.env.AGENTIC_SCREENCAST_LANG = rest[i + 1];
    useLang(rest[i + 1]);
    rest.splice(i, 2);
  }
  const f = rest.indexOf("--format");
  if (f >= 0 && process.argv[2] !== "new") {
    if (!rest[f + 1] || rest[f + 1]!.startsWith("-")) { console.error(msg("cli.formatMissing")); process.exit(2); }
    process.env.AGENTIC_SCREENCAST_FILM_FORMAT = rest[f + 1];
    rest.splice(f, 2);
  }
}
function arg(k: string): string | undefined;
function arg(k: string, d: string): string;
function arg(k: string, d?: string): string | undefined {
  const i = rest.indexOf(`--${k}`);
  return i >= 0 ? rest[i + 1] : d;
}

function sourceArg(): string {
  const named = arg("source");
  if (named !== undefined) return named;
  const switches = new Set(["--code-style", "--summary", "--keys-only", "--json", "--speech", "--visual", "--technical", "--audience", "--checklist"]);
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!;
    if (!token.startsWith("-")) return token;
    if (!switches.has(token)) i++;
  }
  return "story.md";
}
const run = call;
const HOME = resolve(process.env.AGENTIC_SCREENCAST_HOME ?? resolve(process.cwd(), ".agentic-screencast"));
function productionSource(source:string, narration:ReturnType<typeof narrationMode>,
  override: ReturnType<typeof readVoiceOverride>, only?:string, readingPlan=false) {
  const prepared = readSource(source, {
    builtinProvidersOnly: readingPlan, onlyScene: only,
    beforeSceneValidation: (header, scenes) => {
      const voice = resolveBuildVoice(override ?? header.voice, narration, header.audio);
      const selected = selectBuildScenes(scenes, only, narration);
      prepareBuildSpeech(selected, voice, header.pronounce, header.dir, narration);
    },
  });
  return {prepared,voice:resolveBuildVoice(override ?? prepared.voice, narration, prepared.audio)};
}

function readSource(path: string, options?: SourceReadOptions): Source {
  try { return parseSource(path, options); }
  catch (e) {
    const err = e as { sourceError?: boolean; code?: string; message?: string };
    if (err.sourceError || err.code === "ENOENT") {
      console.error(err.sourceError
        ? msg("source.error", { path, why: String(err.message) })
        : msg("source.notFound", { path }));
      process.exit(2);
    }
    throw e;
  }
}

/**
 * Источник → слайды и данные сборки. Само порождение живёт в отдельном
 * модуле: им пользуется и сервер интерфейса записи, и второй способ
 * породить слайды разошёлся бы с первым молча.
 */
function generate(sourcePath: string): { src: Source; pitchFile: string; slidesDir: string } {
  try {
    return generateSlides(readSource(sourcePath));
  } catch (e) {
    console.error(String((e as Error).message));
    process.exit(1);
  }
}

if (cmd && ["slides","check","order","script"].includes(cmd)) {
  const flag = rest.find(arg => /^--(?:pitch|deck)(?:=|$)/.test(arg));
  const error = flag ? msg("cli.sourceOption", { flag: flag.split("=")[0]! }) : unsupportedVoiceOption(rest, false);
  if (error) { console.error(error); process.exit(2); }
}

switch(cmd) {
  case "check-code-page": {
    const file = arg("file");
    if (!file) throw new Error("check-code-page requires --file");
    const {checkCodePage} = await import("../diagnostics.js");
    const result = await checkCodePage(file);
    console.log(JSON.stringify(result));
    if (!result.passed) process.exitCode = 1;
    break;
  }
  case "code-fragment": {
    const file = arg("file");
    if (!file) throw new Error("code-fragment requires --file");
    const { codeFragment } = await import("../provider/slides/code.js");
    console.log(codeFragment(readFileSync(file,"utf8"),arg("lines")));
    break;
  }
  case "handover": {
    try {
      const result = await handover(sourceArg(), {
        film: readBuildFlag(rest, "film"),
        narration: narrationMode(readBuildFlag(rest, "narration")),
        codeStyle: rest.includes("--code-style"),
        technical: rest.includes("--technical"), checklist: rest.includes("--checklist"),
      });
      console.log(JSON.stringify(result, null, 1));
      process.exit(result.verdict === "pass" ? 0 : 1);
    } catch (e) { console.error((e as Error).message); process.exit(2); }
    break;
  }
  case "script": {
    if (rest.includes("--around") && (rest.includes("--scene") ||
      (rest.includes("--visual") ? rest.includes("--speech") : !rest.includes("--speech") || !rest.includes("--audience")))) {
      console.error(msg("cli.aroundSpeech"));
      process.exitCode = 2;
      break;
    }
    if (rest.includes("--visual")) {
      try {
        const path = sourceArg();
        const scene = readBuildFlag(rest, "scene");
        const film = readBuildFlag(rest, "timing-from");
        const source = readSource(path, { onlyScene: scene });
        console.log(JSON.stringify(await visualScript(path, source, { scene, film, around: readBuildFlag(rest, "around"),
          voice: readVoiceOverride(readBuildFlag(rest, "voice-json")), audience:rest.includes("--audience") }), null, 2));
      } catch (error) {
        console.error((error as Error).message);
        process.exitCode = 2;
      }
      break;
    }
    const source = readSource(sourceArg());
    if (rest.includes("--speech")) {
      const voice = arg("voice-json");
      const plan = speechPlan(source, voice ? JSON.parse(voice) : undefined);
      if (rest.includes("--audience")) {
        try {
          const paragraphs = audienceParagraphs(plan, readBuildFlag(rest, "around"));
          console.log(rest.includes("--json") ? JSON.stringify(paragraphs, null, 1) : paragraphs.join("\n\n"));
        } catch (error) {
          console.error((error as Error).message);
          process.exitCode = 2;
        }
        break;
      }
      console.log(rest.includes("--json") ? JSON.stringify(plan, null, 1)
        : plan.scenes.map((scene) => [scene.id, ...scene.beats.map((beat) =>
          `  ${beat.anchor} [${beat.preparation}]\n    text: ${beat.text}\n    speech: ${beat.speech}`)].join("\n")).join("\n\n"));
    } else console.log(toScript(source));
    break;
  }
  case "scenes": {
    const path = sourceArg();
    console.log(JSON.stringify(readSource(path).scenes, null, 1));
    break;
  }
  case "delivery": {
    try {
      console.log(JSON.stringify(await verifyDelivery(sourceArg(), arg("out", `${HOME}/pitch.mp4`)!)));
    } catch (error) {
      console.error(JSON.stringify({status:"failed", reason:(error as Error).message}));
      process.exitCode = 1;
    }
    break;
  }
  case "slides": {
    const source = sourceArg();
    if (rest.includes("--json")) {
      try {
        const {prepared:src,voice}=productionSource(source,narrationMode(readBuildFlag(rest,"narration")),
          readVoiceOverride(readBuildFlag(rest,"voice-json")));
        console.log(JSON.stringify(await preparedScenes(generateSlides(src), source, voice)));
      } catch (error) {
        console.error((error as Error).message);
        process.exitCode = 2;
      }
      break;
    }
    console.log(generate(source).slidesDir);
    break;
  }
  case "order": {
    const { pitchFile } = generate(sourceArg());
    run("order-check.js", [pitchFile]);
    break;
  }
  case "check": {
    const { pitchFile } = generate(sourceArg());
    run("slide-check.js", [pitchFile, arg("at", "0.95"), ...(rest.includes("--code-style") ? ["--code-style"] : [])]);
    break;
  }
  case "paths": {
    //
    console.log(JSON.stringify({ home: HOME, cache: `${HOME}/cache`, ...builtinPaths() }, null, 1));
    break;
  }
  case "schema": {
    if (rest[0] === "cinematic") {
      console.log(JSON.stringify(cinematicJsonSchema(), null, 2));
      break;
    }
    //
    const source = arg("source");
    const declared = source ? JSON.stringify(readSource(source).providers ?? {}) : "{}";

    const kind = rest.find((a, i) => !a.startsWith("--") && rest[i - 1] !== "--source");
    run("schema.js", [declared, ...(kind ? [kind] : [])]);
    break;
  }
  case "lint": {

    run("lint.js", [sourceArg()]);
    break;
  }
}

}
