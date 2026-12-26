#!/usr/bin/env node
import { parseArgs } from "node:util";
import { lint } from "./lint.js";
import { createHash } from "node:crypto";
import { declaredMaterials, sceneSourceInputs } from "./delivery.js";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { defaultsFile, starterVoice } from "./voice/live-profile.js";
import { parseCaptions, parseSource, toPitch } from "./source.js";
import { parseEvents } from "./events.js";
import { generate as generateSlides } from "./generate.js";
import type { Captions } from "./source.js";
import { engineFor } from "./voice/index.js";
import { voiceJobs } from "./voice/request.js";
import { visibleVoiceNotice } from "./voice/notices.js";
import { BUILTIN, isBuiltin, voiceCatalog } from "./voice/builtin.js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { msg, useLang } from "./msg.js";
import { brandTheme, dominantColors, parseHex } from "./brand.js";
import { directionChoice } from "./cinematic.js";
import { DIRECTION_PROFILES } from "./cinematic-compiler.js";
import { cinematicStarter } from "./genre-starters.js";
import { CINEMATIC_GENRES } from "./genre.js";
import { filmMarkdown } from "./film-markdown.js";
import { frameOf, parseFormat, parseZone } from "./format.js";
import {
  buildAudioEnabled, describeBuildFrame, describeBuildVoice, readBuildFlag, readVoiceOverride, unsupportedVoiceOption,
  prepareBuildSpeech, readVoiceRetry, resolveBuildVoice, selectBuildScenes,
} from "./build-options.js";
import { narrationMode } from "./narration.js";
const HERE = dirname(fileURLToPath(import.meta.url));
const cmd = process.argv[2];
const rest = process.argv.slice(3);
// Язык варианта сценария: `--lang ru` у любой команды, читающей сценарий. Уходит
// окружением, чтобы его увидели и дочерние шаги (сборка, линтер, кадры).
{
  const i = rest.indexOf("--lang");
  if (i >= 0) {
    if (!rest[i + 1] || rest[i + 1]!.startsWith("-")) { console.error(msg("cli.langMissing")); process.exit(2); }
    process.env.AGENTIC_SCREENCAST_FILM_LANG = rest[i + 1];
    process.env.AGENTIC_SCREENCAST_LANG = rest[i + 1];
    useLang(rest[i + 1]);
    rest.splice(i, 2);
  }
  // Формат сборки: `build --format vertical` пересобирает слайды, берёт
  // pageVertical у страницы либо кадрирует её исходник и видеоклипы.
  const f = rest.indexOf("--format");
  if (f >= 0 && process.argv[2] !== "new") {
    if (!rest[f + 1] || rest[f + 1]!.startsWith("-")) { console.error(msg("cli.formatMissing")); process.exit(2); }
    process.env.AGENTIC_SCREENCAST_FILM_FORMAT = rest[f + 1];
    rest.splice(f, 2);
  }
}
const VERSION = String((JSON.parse(readFileSync(resolve(HERE, "..", "package.json"), "utf8")) as {
  version: string;
}).version);
const VOICES_USAGE = `  agentic-screencast voices [--engine <name> | --voice-json '{...}']
  agentic-screencast voices --all
  agentic-screencast voices --plan cast.json  (check local role recordings without synthesis)
  agentic-screencast voices --setup <openai|speechkit> [--port 3727]`;
const usage = {
  build:"build [story.md] [--out film.mp4] [--check | --preflight] [--only id] [--lang ru] [--format vertical|square|landscape] [--narration spoken|silent] [--voice-json '{...}'] [--allow-paid] [--retry token] [--accept scene/issue] [--code-style] [--details] [--keys-only]",
  review:"review film.mp4 [--source story.md] [--scene id | --around id] [--audience] [--json]",
  record:"record [--source story.md]",
  web:"web film.mp4 [--out directory] [--formats av1,vp9,h264] [--width 1280] [--quality high|balanced|small] [--mute] [--captions file] [--thumbs 2] [--gif 2-8]",
  snapshot:"snapshot config.json [directory]",
  voices:VOICES_USAGE.trim().replace("agentic-screencast ",""),
  new:'new [genre] [--title "Heading"] [--cinematic] [--out story.md] [--lang ru] [--format vertical|square|landscape] [--zone plain|platform] [--captions-json \'{...}\'] [--voice-json \'{...}\'] [--no-defaults]\nUse --title alone for one shot. Optional examples: '+CINEMATIC_GENRES.join(", "),
  frames:"frames [story.md] [--scene id | --except id] [--at 80%|2.4s|b2|@moment] [--out sheet.png] [--timing-from film.mp4]\n  agentic-screencast frames story.md --strip [--scene id | --except id] [--from s] [--to s] [--every s] [--inspect] [--compare earlier.json [--align events]] [--out sheet.png]\nBoth accept --lang and --format. Use seconds from the start of the film or selected scene. Use --at or --timing-from separately. A strip writes clean frames, timed PNG sheets and a JSON manifest. Joins show both scenes separately. Audio cues show the plan. Compare by local time or use --align events for named intervals. Resolve review addresses with locateFrame from agentic-screencast/compiler.",
  sheet:"sheet clip [--count 12 | --every 2] [--from s --to s] [--out sheet.png]",
  animatic:"animatic story.md [--scene id] [--narration silent|spoken] [--allow-paid] [--retry token]\nRequires a motion scene. For source frames without encoding use frames --strip.",
  theme:"theme --from logo.png [--base neutral] | --colors '#a,#b'",
};
const HELP = "Agentic Screencast " + VERSION + "\nBuild reproducible videos from Markdown.\n  agentic-screencast build story.md --out film.mp4\n  agentic-screencast review film.mp4\n\nOther operations: " +
  Object.keys(usage).slice(2).join(", ") + "\nRun agentic-screencast <operation> --help for options." +
  "\nStart without a genre: new --title \"My film\"\nInspect before export: frames story.md --strip\n" +
  "Shared Markdown: {{include: part.md}} or {{include: notes.md#key}}. Illustrated reading: {{board: notes.md#key}}.\n" +
  "Local cast: voices --plan cast.json, then events: {{takes: cast.json}}.\n" +
  "Choose by task and material: " + resolve(HERE, "../docs/knowledge.md") +
  "\nScene events, camera and animation: " + resolve(HERE, "../docs/staging.md") +
  "\nFields, examples and JavaScript exports: " + resolve(HERE, "../docs/atlas.md") +
  "\nSchemas: sceneSchema(), motionSchema(), eventSchema and takeSheetSchema from agentic-screencast/compiler.";
if (rest.includes("--help") || rest.includes("-h")) {
  if (!cmd || !Object.hasOwn(usage,cmd)) { console.error(HELP); process.exit(2); }
  console.log("agentic-screencast " + usage[cmd as keyof typeof usage]);
  process.exit(0);
}
function arg(k: string): string | undefined;
function arg(k: string, d: string): string;
function arg(k: string, d?: string): string | undefined {
  const i = rest.indexOf(`--${k}`);
  return i >= 0 ? rest[i + 1] : d;
}

// Не передавать имя внешней программы в engineFor, пока не проверен весь вызов.
function voiceCommand(args: readonly string[]) {
  if (!args.length) return { kind: "list", engine: "speechkit" } as const;
  if (args.length === 1 && args[0] === "--all") return { kind: "catalog" } as const;
  if (args.length === 2 && args[0] === "--plan" && args[1] && !args[1].startsWith("-"))
    return { kind: "plan", path: args[1] } as const;
  const setup = readBuildFlag(args, "setup");
  if (setup !== undefined) {
    const port = readBuildFlag(args, "port");
    if (args.length !== (port === undefined ? 2 : 4) || !isBuiltin(setup)) {
      throw new Error(VOICES_USAGE);
    }
    if (port !== undefined && (!/^\d+$/.test(port) || Number(port) > 65535)) {
      throw new Error("--port expects an integer from 0 to 65535");
    }
    return { kind: "setup", engine: BUILTIN[setup]!, port: port === undefined ? undefined : Number(port) } as const;
  }
  if (args.length !== 2) throw new Error(VOICES_USAGE);
  const engine = readBuildFlag(args, "engine") ?? readVoiceOverride(readBuildFlag(args, "voice-json"))?.engine;
  if (typeof engine !== "string" || !engine.trim()) throw new Error(VOICES_USAGE);
  return { kind: "list", engine } as const;
}
function sourceArg(): string {
  const named = arg("source");
  if (named !== undefined) return named;
  const switches = new Set(["--code-style", "--json", "--strip", "--inspect"]);
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!;
    if (!token.startsWith("-")) return token;
    if (!switches.has(token)) i++;
  }
  return "story.md";
}

// Команда работает в своём процессе, а тот — в своей группе процессов: прерывание команды
// (Ctrl+C, SIGTERM) пересылается всей группе, и сборка уходит вместе со своими ffmpeg и
// браузерами. Прежде ждали синхронно, и прерванная команда оставляла сборку жить сиротой.
const run = (file: string, args: string[]): void => {
  const child = spawn("node", [resolve(HERE, file), ...args], { stdio: "inherit", detached: true });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(sig, () => { try { process.kill(-child.pid!, sig); } catch { /* группа уже закончилась */ } });
  }
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 128 + 15 : 1)));
};

const HOME = resolve(process.env.AGENTIC_SCREENCAST_HOME ?? resolve(process.cwd(), ".agentic-screencast"));

// Resolve preferences once when authoring. Builds always read the saved film.
function starterOptions(args: string[]) {
  const flags = parseArgs({args, options:{
    title:{type:"string"}, out:{type:"string"}, format:{type:"string"}, cinematic:{type:"boolean"},
    zone:{type:"string"}, "voice-json":{type:"string"}, "captions-json":{type:"string"}, "no-defaults":{type:"boolean"},
  }}).values;
  const file = defaultsFile;
  let defaults: Record<string, unknown> = {};
  const personal=!flags["no-defaults"] && process.env.AGENTIC_SCREENCAST_NO_DEFAULTS !== "1";
  if (personal && existsSync(file)) {
    try {
      defaults = JSON.parse(readFileSync(file,"utf8"));
      if (!defaults || typeof defaults !== "object" || Array.isArray(defaults) ||
        Object.keys(defaults).some(k => !["lang","format","zone","voice","captions"].includes(k)) ||
        ["lang","format","zone"].some(k => k in defaults && typeof defaults[k] !== "string")) throw new Error();
    } catch { throw new Error("Invalid starter settings in " + file); }
  }
  const lang = process.env.AGENTIC_SCREENCAST_FILM_LANG ?? defaults.lang as string | undefined;
  const format = flags.format ?? defaults.format as string | undefined;
  const zone = flags.zone ?? defaults.zone as string | undefined;
  const captions = flags["captions-json"] ?? JSON.stringify(defaults.captions);
  const choice=readVoiceOverride(flags["voice-json"] ?? JSON.stringify(defaults.voice));
  if(choice)resolveBuildVoice(choice);
  const voice = flags["voice-json"]===undefined&&personal ? starterVoice(choice) : choice;
  if (voice && !voice.engine) throw new Error(msg("build.voiceEngine"));
  if(voice!==choice&&voice)resolveBuildVoice(voice);
  return { ...flags, lang, format:format === undefined ? undefined : parseFormat(format),
    zone:zone === undefined ? undefined : parseZone(zone), voice,
    captions:captions === undefined ? undefined : parseCaptions(captions) };
}

/** The selected scene owns its presentation. External subtitles are a film-wide export. */
function plannedCaptions(film?: Captions, scenes?: readonly {captions?:Captions}[]) {
  const active = scenes?.length === 1 ? scenes[0]?.captions ?? film : film;
  return { style: active?.style ?? "bar", everywhere: active?.everywhere === true, srt: film?.srt === true };
}

function productionSource(source:string, narration:ReturnType<typeof narrationMode>,
  override: ReturnType<typeof readVoiceOverride>, only?:string, readingPlan=false) {
  const prepared = parseSource(source, {
    builtinProvidersOnly: readingPlan, onlyScene: only,
    beforeSceneValidation: (header, scenes) => {
      const voice = resolveBuildVoice(override ?? header.voice, narration, header.audio);
      const selected = selectBuildScenes(scenes, only, narration);
      prepareBuildSpeech(selected, voice, header.pronounce, header.dir, narration);
    },
  });
  return {prepared,voice:resolveBuildVoice(override ?? prepared.voice, narration, prepared.audio)};
}

function blocked(source:string, reason:string) {
  const clean = sanitize(reason);
  console.log(JSON.stringify({status:"blocked",source,reason:clean,next:"Correct the reported input or permission and repeat the same build."}));
  console.error(clean);
  process.exitCode = 2;
}

function redact(_key:string,v:unknown) { return typeof v === "string" ? sanitize(v) : v; }
function sanitize(reason:string) {
  return reason.replace(/(?:sk-[a-zA-Z0-9_-]{10,}|Bearer [^\s]+|(?:api[_-]?key|token|password)\s*[:=]\s*[^\s,]+)/gi,"[redacted]");
}

function render(args:string[],source:string) {
  const child = spawn(process.execPath,[resolve(HERE,"build.js"),...args],{stdio:["inherit","pipe","pipe"],detached:true});
  for (const sig of ["SIGINT","SIGTERM","SIGHUP"] as const)
    process.on(sig,() => {try { process.kill(-child.pid!,sig); } catch { /* already stopped */ }});
  let error = "", output = "";
  createInterface({input:child.stderr, crlfDelay:Infinity}).on("line",line => {
    const notice = visibleVoiceNotice(line);
    if (!notice) error = (error+line+"\n").slice(-6000);
    if (notice || args.includes("--details")) process.stderr.write(sanitize(line)+"\n");
  });
  child.stdout.setEncoding("utf8").on("data",(chunk:string) => { output += chunk; });
  child.on("error",err => { error = err.message; });
  child.on("close",(code,signal) => {
    if (output.trim()) {
      try {
        const data = JSON.parse(output);
        if ((!code && !signal) || data.status === "blocked" || data.result?.status === "blocked") {
          if (data.status === "blocked") {
            const issues = [...(data.failures ?? data.problems ?? [])].map((p:unknown)=>sanitize(
              typeof p === "string" ? p.split(" :: ")[0]! : JSON.stringify(p)));
            const compact = {status:"blocked",source,phase:data.phase ?? "export",problems:issues,
              ...(args.includes("--preflight")?{timing:"estimated"}:{}),
              next:"Correct the named scene or target and repeat the same build."};
            console.log(JSON.stringify(args.includes("--details") ?
              {...data,...compact,focus:data.focus?.map((row:Record<string,unknown>)=>({...row,expression:undefined})),failures:issues}
              : compact,(_k,v)=>typeof v === "string"?sanitize(v):v));
          } else if (args.includes("--details") || args.includes("--keys-only")) process.stdout.write(output);
          else console.log(JSON.stringify(data,redact));
          process.exitCode = code ?? 1;
          return;
        }
      } catch { /* no complete result */ }
    }
    blocked(source,error.trim().split("\n").filter(l=>l.trim() && !/^[╚═║]/u.test(l)).at(-1) || "Incomplete render " + (signal ?? code));
  });
}
switch(cmd) {
  case undefined:
  case "--help":
  case "-h": console.log(HELP); break;
  case "review": {
    try {
      const { reviewFilm } = await import("./film-review.js");
      console.log(await reviewFilm(rest, "story.md"));
    } catch (error) {
      console.error((error as Error).message);
      process.exitCode = 2;
    }
    break;
  }
  case "--version":
  case "-v": {
    console.log(VERSION);
    break;
  }
  case "build": {
    let source = "story.md";
    try {
      const readingPlan = rest.includes("--check");
      const seen = new Set<string>();
      for (const token of rest) {
        if (token === "--") throw new Error("Specify a source file and explicit options.");
        if (!token.startsWith("--") || token === "--accept") continue;
        if (seen.has(token)) throw new Error("Duplicate option " + token.split("=")[0]);
        seen.add(token);
      }
      const obsolete = rest.find(x=>/^--(?:pitch|deck)(?:=|$)/.test(x));
      if (obsolete) throw new Error(msg("cli.sourceOption",{flag:obsolete.split("=")[0]!}));
      const invalid = unsupportedVoiceOption(rest);
      if (invalid) throw new Error(invalid);
      for (const flag of ["only","source","out","voice-json","narration","retry","accept"]) readBuildFlag(rest,flag);
      if (rest.includes("--preflight") && ["--allow-paid","--retry","--keys-only","--check"].some(flag => rest.includes(flag)))
        throw new Error("Use --preflight without --check, --allow-paid, --retry or --keys-only.");
      const args = parseArgs({args:rest,allowPositionals:true,strict:true,options:{
        ...Object.fromEntries(["source","out","only","voice-json","narration","retry"].map(name => [name,{type:"string" as const}])),
        ...Object.fromEntries(["check","preflight","allow-paid","code-style","details","keys-only"].map(name => [name,{type:"boolean" as const}])),
        accept:{type:"string",multiple:true},
      }});
      if (args.positionals.length > (rest.includes("--source") ? 0 : 1) || rest.some(x=>x.startsWith("--") && x.includes("=")))
        throw new Error("Specify one Markdown file. Use --option value.");
      source = readBuildFlag(rest,"source") ?? args.positionals[0] ?? "story.md";
      let narration = narrationMode(readBuildFlag(rest, "narration"));
      const override = readVoiceOverride(readBuildFlag(rest, "voice-json"));
      const retry=readVoiceRetry(rest);
      const only = readBuildFlag(rest, "only");
      const out = readBuildFlag(rest, "out") ?? resolve(HOME,only ? "preview.mp4" : "pitch.mp4");
      if (!/\.mp4$/i.test(out) || resolve(out) === resolve(source)) throw new Error("Use a separate .mp4 output path.");
      if (!existsSync(source)) throw new Error(msg("source.notFound",{path:source}));
      const keysOnly = rest.includes("--keys-only");
      const codeStyle = rest.includes("--code-style");
      const operation = { action: keysOnly ? "keys-only" : "export", out: keysOnly ? null : resolve(out), codeStyle };
      const flags = [
        ...(codeStyle ? ["--code-style"] : []),
        ...(narration ? ["--narration", narration] : []),
        ...(rest.includes("--details") ? ["--details"] : []),
        ...(rest.includes("--allow-paid") ? ["--allow-paid"] : []),
        ...(retry ? ["--retry",retry] : []),
        ...(only !== undefined ? ["--only", only] : []),
        ...(keysOnly ? ["--keys-only"] : []),
      ];

      const storyDigest = readingPlan || !existsSync(source) ? undefined
        : createHash("sha256").update(readFileSync(source)).digest("hex");
      const {prepared,voice} = productionSource(source,narration,override,only,readingPlan);
      const voiceWidth=voiceJobs(voice.engine,retry);
      const scenes = selectBuildScenes(prepared.scenes, only, narration);
      const execution = describeBuildVoice(voice).execution;
      const spoken = scenes.some(s => s.beats.length > 0) && voice.engine !== "stub" && prepared.audio !== false;
      if (!narration && !keysOnly && spoken) { narration = "spoken"; flags.push("--narration",narration); }
      if (!narration && prepared.audio === false && voice.engine === "stub") { narration = "silent"; flags.push("--narration",narration); }
      const findings = only || keysOnly ? [] : lint(prepared);
      if (readingPlan) {
        const directed = prepared.cinematicFilm ? toPitch({ ...prepared, scenes: [...scenes] }) : undefined;
        const film = directed?.cinematicFilm;
        const directions = film?.scenes.map(scene => {
          const choice = directionChoice(film, scene);
          return { ...choice, theme: DIRECTION_PROFILES[choice.direction].theme,
            effects: scene.effects ?? film.effects ?? true };
        });
        console.log(JSON.stringify({
          ...operation, status:"preview", ...(findings.length ? {findings} : {}), requiresPaidFlag:scenes.some(s => s.beats.length) && execution === "network", source: resolve(source), lang: prepared.lang ?? null, ...describeBuildFrame(prepared.frame),
          narration: narration ?? null, audio: buildAudioEnabled(narration, prepared.audio), voice: describeBuildVoice(voice),
          ...(voice.engine==="openai"&&process.env.AGENTIC_SCREENCAST_VOICE_JOBS!==undefined?{voiceJobs:voiceWidth}:{}),
          captions: plannedCaptions(prepared.captions, directed?.scenes),
          scenes: scenes.map(({id, provider, kind, beats, fields}, i) => ({id, provider,
            kind: film?.scenes.find(s => s.id === id)?.kind ?? kind, beats: beats.length,
            ...(fields.events ? {events:parseEvents(fields.events).length} : {}),
            ...(directed && directed.scenes[i]!.cinematic !== undefined ? { ...directions?.[directed.scenes[i]!.cinematic!], captions: directed.scenes[i]!.captions } : {})})),
        }, redact, 2));
        break;
      }
      const missing = findings.filter(f=>f.id === "cinematic-material");
      if (missing.length) throw new Error(missing.map(f=>f.message).join("\n"));
      if (rest.includes("--preflight")) {
        const { pitchFile } = generateSlides(prepared, { onlyScene:only });
        render(["--result","--preflight","--pitch",pitchFile,...flags,"--voice-json",JSON.stringify(voice)],source);
        break;
      }
      if (voice.engine && scenes.some(s => s.beats.length) && execution === "network" && !rest.includes("--allow-paid"))
        throw new Error("Network voice " + voice.engine + " requires spending permission. After approval add --allow-paid or choose a local voice.");
      const { pitchFile, sourceFiles } = generateSlides(prepared, { onlyScene:only });
      const sourceInputs = keysOnly ? [] : only ? [...declaredMaterials(prepared),...sourceFiles.map(path=>({path}))]
        : await sceneSourceInputs(prepared, sourceFiles, voice);
      render(["--result","--pitch", pitchFile, ...flags,"--accepted",JSON.stringify(args.values.accept ?? []),"--source-notices",JSON.stringify(findings), "--story-sha256", storyDigest!,
        "--source-path", resolve(source), "--source-inputs", JSON.stringify(sourceInputs),
        "--out", out, "--voice-json", JSON.stringify(voice)],source);
    } catch (error) {
      blocked(source,msg("build.preflight", { why: (error as Error).message }));
    }
    break;
  }
  case "record": {
    // Интерфейс записи: страница поднимается своим сервером, потому что
    // микрофон браузер даёт только в защищённом контексте, а `file://`
    // туда не входит.
    // Запуск НЕ блокирующий, в отличие от прочих подкоманд: сервер живёт
    // до Ctrl+C, а при spawnSync родитель не может обработать сигнал —
    // он умирает первым и оставляет сервер сиротой, с занятым портом
    // и неубранным каталогом картинок. Сигнал передаётся серверу, и код
    // выхода — его.
    const server = spawn("node", [resolve(HERE, "record.js"), ...rest], { stdio: "inherit" });
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.on(signal, () => { server.kill(signal); });
    }
    server.on("exit", (code, signal) => process.exit(signal ? 0 : code ?? 0));
    break;
  }
  case "snapshot": {
    // Снятие страниц приложения в подложки. Отдельной командой, а не
    // отдельным файлом: у инструмента одна точка входа, и документировать
    // вторую значило бы обещать читателю два разных способа запуска.
    run("snapshot.js", rest);
    break;
  }
  case "animatic": {
    run("animatic.js", rest);
    break;
  }
  case "new": {
    // Заготовка сценария по жанру: копия скелета и его страниц рядом с материалом.
    const genre = rest[0]?.startsWith("-") ? undefined : rest[0];
    const dir = resolve(HERE, "..", "templates");
    const genres = readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md" && f !== "checklist.md").map((f) => f.replace(/\.md$/, ""));
    if (genre !== undefined && !genres.includes(genre)) {
      console.error(usage.new);
      process.exit(2);
    }
    let options;
    try {
      options = starterOptions(genre === undefined ? rest : rest.slice(1));
    } catch (error) {
      console.error((error as Error).message); process.exit(2);
    }
    const cinematic = options.cinematic;
    const out = resolve(options.out ?? "story.md");
    if (existsSync(out)) { console.error(msg("cli.exists", { path: out })); process.exit(2); }
    const { lang, captions, zone } = options;
    if (lang !== undefined && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/u.test(lang)) {
      console.error(msg("cli.langTag", { lang })); process.exit(2);
    }
    // A project with its own heading needs neither sample claims nor the template's assets.
    if (options.title !== undefined || genre === undefined) {
      const title = options.title ?? (lang === "ru" ? "Без названия" : "Untitled");
      if (!title?.trim() || title.startsWith("--") || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(title)) {
        console.error("--title requires a single nonblank line"); process.exit(2);
      }
      const heading = title.trim();
      const format = options.format ?? "landscape";
      const voice = options.voice ?? {engine:"stub", name:"silent", cps:format === "landscape" ? 15 : 13};
      mkdirSync(dirname(out), {recursive:true});
      if (cinematic) {
        const source = "title.html";
        const text = heading.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
        const html = `<!doctype html><meta charset="utf-8"><title>${text}</title>
<style>body{display:grid;place-items:center;margin:0;height:100vh;background:var(--bg);color:var(--ink)}h1{font-family:var(--display);font-size:7vmin;line-height:1.1;max-width:76vw;text-align:center;overflow-wrap:anywhere}</style>
<h1>${text}</h1>\n`;
        const material = resolve(dirname(out), source);
        if (existsSync(material)) { console.error(msg("cli.exists", {path:material})); process.exit(2); }
        writeFileSync(material, html, {flag:"wx"});
        const scenes = [{id:"opening", kind:"reveal", material:{source}, beats:[], duration:4}];
        writeFileSync(out, filmMarkdown({genre, lang:lang ?? "en", frame:frameOf(format, {fps:30}), zone:zone ?? "plain", voice, captions, scenes},heading), {flag:"wx"});
      } else {
        const lines = ["# " + heading, "lang: " + (lang ?? "en"), "format: " + format, "zone: " + (zone ?? "plain"),
          ...(captions ? ["captions: " + JSON.stringify(captions)] : []),
          "voice: " + JSON.stringify(voice), "", "## opening · slides.hero", "title: " + heading, "duration: 4", ""];
        writeFileSync(out, lines.join("\n"), {flag:"wx"});
      }
      console.log(JSON.stringify({scenario:out, next:"agentic-screencast build " + JSON.stringify(out)}));
      break;
    }
    if (cinematic) {
      const kind = CINEMATIC_GENRES.find(name => name === genre);
      if (!kind) throw new Error("No cinematic starter for " + genre);
      const scenes = cinematicStarter(kind);
      const frame = frameOf(options.format ?? "landscape", {fps:30});
      const pages = resolve(dirname(out), "pages");
      mkdirSync(pages, { recursive:true });
      for (const file of new Set(["pages/starter.css", ...scenes.map(scene => scene.material.source)])) {
        const path = resolve(dirname(out), file);
        if (!existsSync(path)) copyFileSync(resolve(dir, file), path);
      }
      writeFileSync(out, filmMarkdown({genre, lang:lang ?? "ru", frame, zone, captions,
        voice:options.voice ?? {engine:"stub", name:"silent", cps:13}, scenes}), {flag:"wx"});
      console.log(JSON.stringify({scenario:out, pages, ...(lang && !/^ru(?:-|$)/.test(lang)
        ? {note:"The starter uses Russian sample text. Localize the words and HTML before publishing."} : {}), next: "agentic-screencast build " + JSON.stringify(out)}));
      break;
    }
    let text = readFileSync(resolve(dir, `${genre}.md`), "utf8");
    // Язык ролика — сразу в шапке: от него зависят надзаголовки слайдов, переносы и правила
    // чтения. Заготовки в угловых скобках — указания пишущему на любом языке; их заменяют текстом.
    // Общий разбор снял `--lang` в окружение варианта сценария; у `new` он значит язык заготовки.
    if (lang !== undefined) {
      text = text.replace(/^lang: .*$/m, `lang: ${lang}`);
    }
    const format = options.format;
    if (format) {
      text = /^format: .*$/m.test(text) ? text.replace(/^format: .*$/m, `format: ${format}`)
        : text.replace(/^(lang: .*)$/m, `$1\nformat: ${format}`);
      // Каше — приём широкого кадра: в высоком от него осталась бы узкая лента.
      if (format !== "landscape") text = text.replace(/^look: trailer$/m, "look: cinematic");
      // Ролик для телефона: где его смотрят (`zone`) — решение брифа, и строка стоит в шапке, чтобы
      // его приняли, а не унаследовали; речь для телефона плотнее не бывает — 13 знаков в секунду
      // (docs/vertical-video.md), и черновик меряет сцены этим темпом.
      if (format !== "landscape") {
        if (!/^zone: /m.test(text)) text = text.replace(/^(format: .*)$/m, "$1\nzone: platform");
        text = text.replace(/^(voice: \{"engine":"stub",[^\n]*"cps":)15\}$/m, "$113}");
      }
    }
    const body = text.indexOf("\n## ");
    let header = text.slice(0,body);
    for (const [key, value] of Object.entries({zone, voice:options.voice, captions})) {
      if (value === undefined) continue;
      const line = key + ": " + (typeof value === "string" ? value : JSON.stringify(value));
      const field = new RegExp("^" + key + ": .*", "m");
      header = field.test(header) ? header.replace(field, () => line) : header.trimEnd() + "\n" + line + "\n";
    }
    text = header + text.slice(body);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text, {flag:"wx"});
    const pages = resolve(dirname(out), "pages");
    mkdirSync(pages, { recursive: true });
    for (const f of readdirSync(resolve(dir, "pages"))) {
      if (!text.includes("pages/" + f)) continue;
      if (!existsSync(resolve(pages, f))) copyFileSync(resolve(dir, "pages", f), resolve(pages, f));
    }
    console.log(JSON.stringify({ scenario: out, pages, next: `agentic-screencast build ${JSON.stringify(out)}` }, null, 1));
    break;
  }
  case "web": {
    // Готовый ролик — в форматах для страницы: AV1, VP9 и запасной H.264, постер и <video>.
    run("web.js", rest);
    break;
  }
  case "frames": {
    if (rest.includes("--strip")) {
      try {
        const parsed = parseArgs({args:rest,allowPositionals:true,strict:true,tokens:true,options:{
          ...Object.fromEntries(["out","scene","except","from","to","every","compare","at","timing-from","align"]
            .map(name => [name,{type:"string" as const}])),
          source:{type:"string"}, strip:{type:"boolean"}, inspect:{type:"boolean"},
        }});
        if (parsed.positionals.length > (parsed.values.source === undefined ? 1 : 0))
          throw new Error("Specify one Markdown file.");
        const seen = new Set<string>();
        for (const token of parsed.tokens) if (token.kind === "option") {
          if (token.inlineValue || token.value === "") throw new Error("Use --option value.");
          if (seen.has(token.name)) throw new Error("Duplicate option --" + token.name);
          seen.add(token.name);
        }
      } catch (error) {
        console.error((error as Error).message);
        process.exit(2);
      }
    }
    // Кадры без сборки: лист по одному кадру на сцену или один кадр сцены.
    run("frames.js", [sourceArg(), ...rest.filter((x, i) => x !== "--source" && rest[i - 1] !== "--source"
      && !(i === 0 && !x.startsWith("-")))]);
    break;
  }
  case "sheet": {
    // Лист кадров сырого клипа с таймкодами — выбрать куски from/to без сборки.
    run("sheet.js", rest);
    break;
  }
  case "theme": {
    // Тема в фирменных цветах: по картинке бренда или по названным цветам.
    // В стандартный вывод идёт JSON, строка для шапки — в него же и в поток
    // ошибок для человека.
    const from = arg("from"), colors = arg("colors");
    if (!from && !colors) {
      console.error(msg("cli.themeUsage"));
      process.exit(2);
    }
    try {
      const found = colors ? colors.split(/[\s,]+/).filter(Boolean).map(parseHex) : dominantColors(from!);
      const theme = brandTheme(found, arg("base", "neutral"));
      const header = `theme: ${JSON.stringify(theme)}`;
      process.stderr.write(`${header}\n`);
      console.log(JSON.stringify({ found: found.map((c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")),
        theme, header }, null, 1));
    } catch (e) {
      console.error(String((e as Error).message));
      process.exit(1);
    }
    break;
  }
  case "voices": {
    let action;
    try { action = voiceCommand(rest); }
    catch (error) { console.error((error as Error).message); process.exit(2); }
    try {
      if (action.kind === "plan") {
        const { planTakes } = await import("./cast.js");
        console.log(JSON.stringify(planTakes(action.path), null, 1));
      } else if (action.kind === "setup") {
        const { setupVoice } = await import("./voice/setup.js");
        await setupVoice(action.engine, action.port);
      } else {
        const voices = action.kind === "catalog" ? await voiceCatalog() : await engineFor({ engine: action.engine }).voices();
        console.log(JSON.stringify(voices, null, 1));
      }
    } catch (e) {
      console.error(String((e as Error).message));
      process.exit(1);
    }
    break;
  }
  default:
    console.error(`${msg("cli.unknownCommand", { cmd: String(cmd) })}\n\n${HELP}`);
    process.exit(1);
}
