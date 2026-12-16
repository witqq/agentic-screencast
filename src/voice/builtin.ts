// Поставляемые движки голоса. Питон не нужен ни одному: сеть, системная
// команда и ffmpeg покрывают всё.
//
// Движок `recorded` не синтезирует, а находит
// записанное человеком. Он живёт в соседнем файле, потому что у него
// своё устройство: хранилище, адресация по тексту реплики и настоящий
// отпечаток. Договор при этом один на всех, и сборщик их не различает.
//
// Локальный синтез Silero остался питоновским и живёт ВНЕ инструмента:
// он держится за torch, а torch тянет окружение на шестьсот мегабайт.
// Как подключить его внешней реализацией договора — в README.
import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { durationOf, ff, FFMPEG, FFPROBE } from "./audio.js";
import { personalKeyFile, providerKey } from "./credentials.js";
import { openai } from "./openai.js";
import { createSpeechKitRequest, speechkitPolicy } from "./speechkit-request.js";
import { recorded } from "./recorded.js";
import { langOf, msg } from "../msg.js";
import { CHANNELS, SAMPLE_RATE, type SynthResult, type VoiceData, type VoiceEngine } from "./types.js";

export { durationOf };

const said = (file: string, voice: VoiceData, engine: string): SynthResult => ({
  file, duration: durationOf(file), engine, voice: String(voice.name ?? ""),
});

const speechkitRequest = createSpeechKitRequest();
const SPEECHKIT_URL = "https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize";
// Список сверен ЖИВЫМИ вызовами, а не документацией: 24 августа 2026 каждое
// имя отправлено в API, и оставлены только те, что дали ответ 200. Прежний
// список врал в обе стороны — в нём были dasha и kirill, которых API отвергает
// с «Unsupported voice is requested», и не было oksana, sasha, nastya, john,
// madi_ru, которых принимает. Голоса «alisa» и «alice» API не знает.
const SPEECHKIT_VOICES = ["kuznetsov", "filipp", "ermil", "zahar", "john", "madi_ru",
  "alena", "jane", "marina", "omazh", "oksana", "sasha", "nastya"];

function speechkitVoiceSettings(voice: VoiceData) {
  if (typeof voice.name !== "string" || !voice.name.trim()) throw new Error(msg("build.speechkitVoice"));
  if (voice.key_env !== undefined) {
    if (typeof voice.key_env !== "string" || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(voice.key_env)) {
      throw new Error(langOf() === "ru" ? "SpeechKit: укажите имя переменной в key_env."
        : "SpeechKit: key_env must name an environment variable.");
    }
    const variable = voice.key_env.toUpperCase();
    if (Object.values(BUILTIN).some(e => e !== speechkit && e.credential?.env.toUpperCase() === variable)) {
      throw new Error(langOf() === "ru" ? "SpeechKit: key_env зарезервирована для другого провайдера."
        : "SpeechKit: key_env is reserved for another provider.");
    }
  }
  return { name: voice.name, lang: String(voice.lang ?? "ru-RU"), speed: String(voice.speed ?? 1) };
}

function systemVoiceName(voice: VoiceData): string {
  return String(voice.name ?? "Milena");
}

/** Yandex SpeechKit: синтез по сети. Отвечает сырым потоком — заворачиваем. */
const speechkit: VoiceEngine = {
  name: "speechkit",
  credential: {
    label: "Yandex SpeechKit", env: "CLOUD_KEY",
    url: "https://yandex.cloud/en/docs/iam/operations/authentication/manage-api-keys",
    guide: {
      ru: "Создайте API-ключ сервисного аккаунта с ролью ai.speechkit-tts.user в нужном каталоге Yandex Cloud.",
      en: "Create an API key for a service account with the ai.speechkit-tts.user role in your Yandex Cloud folder.",
    },
  },
  settings(voice) { speechkitPolicy(); return speechkitVoiceSettings(voice); },
  voices: () => SPEECHKIT_VOICES,
  async synth(text, voice, out) {
    const { name, lang, speed } = speechkitVoiceSettings(voice);
    const body = new URLSearchParams({
      text,
      lang,
      voice: name,
      speed,
      format: "lpcm",
      sampleRateHertz: String(SAMPLE_RATE),
    });
    const key = providerKey(speechkit, voice.key_env == null ? undefined : String(voice.key_env));
    const audio = await speechkitRequest(SPEECHKIT_URL, {
      method: "POST",
      headers: { Authorization: `Api-Key ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }, speechkitPolicy());
    const raw = `${out}.pcm`;
    writeFileSync(raw, Buffer.from(audio));
    ff(["-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS), "-i", raw, out]);
    rmSync(raw, { force: true });
    return said(out, voice, "speechkit");
  },
};

/**
 * Заглушка: тишина нужной длины. Нужна не для красоты — на ней гоняются
 * сквозные проверки, потому что она не тратит ни сети, ни денег.
 */
const stub: VoiceEngine = {
  name: "stub",
  voices: () => ["nullvoice"],
  synth(text, voice, out) {
    const secs = Math.max(0.5, text.length / Number(voice.cps ?? 15));
    ff(["-f", "lavfi", "-i", `anullsrc=r=${SAMPLE_RATE}:cl=mono`, "-t", secs.toFixed(3), out]);
    return said(out, voice, "stub");
  },
};

/** Системный синтез macOS: точка отсчёта, доступная без всего. */
const say: VoiceEngine = {
  name: "say",
  settings: voice => ({ name: systemVoiceName(voice) }),
  voices() {
    if (process.platform !== "darwin") return [];
    const lines = execFileSync("/usr/bin/say", ["-v", "?"], { encoding: "utf8" });
    return lines.split("\n").flatMap(line => {
      const match = /^(.+?)\s+\S+\s+#/.exec(line);
      return match ? [match[1]] : [];
    });
  },
  synth(text, voice, out) {
    const aiff = `${out}.aiff`;
    execFileSync("/usr/bin/say", ["-v", systemVoiceName(voice), "-o", aiff, text]);
    ff(["-i", aiff, "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS), out]);
    rmSync(aiff, { force: true });
    return said(out, voice, "say");
  },
};

/** Piper: внешняя команда, если она у пользователя есть. */
const piper: VoiceEngine = {
  name: "piper",
  voices: () => [],
  synth(text, voice, out) {
    execFileSync("piper", ["-m", String(voice.name ?? ""), "-f", out], { input: text });
    return said(out, voice, "piper");
  },
};

export const BUILTIN: Record<string, VoiceEngine> = {
  [speechkit.name]: speechkit,
  [openai.name]: openai,
  [stub.name]: stub,
  [say.name]: say,
  [piper.name]: piper,
  [recorded.name]: recorded,
};

/** Есть ли поставляемый движок с таким именем. */
export const isBuiltin = (name: string): boolean => Object.hasOwn(BUILTIN, name);

export function executionOf(name: string) {
  if (!isBuiltin(name)) return "external";
  return BUILTIN[name].credential ? "network" : "local";
}

export async function voiceCatalog() {
  return Promise.all(Object.values(BUILTIN).map(async engine => ({
    engine: engine.name, voices: await engine.voices(), execution: executionOf(engine.name),
    setup: !!engine.credential && process.platform !== "win32",
  })));
}

/**
 * Ресурсы, которые поставляемые движки разрешают САМИ при нынешнем
 * окружении. Сюда попадает то, что движок может увести не туда: кэши,
 * файлы моделей, поставляемые бинарники. Системные команды, вызываемые
 * по своему постоянному адресу, сюда не входят — у них нет умолчания,
 * которое могло бы уехать.
 *
 * Спрашивается это затем, чтобы проверка «умолчания не уводят наружу»
 * задавала вопрос движку, а не догадывалась о нём.
 */
export function builtinPaths(): Record<string, string> {
  const out: Record<string, string> = { ffmpeg: FFMPEG, ffprobe: FFPROBE };
  for (const e of Object.values(BUILTIN)) {
    Object.assign(out, e.paths?.() ?? {});
    if (e.credential && process.platform !== "win32") out[`${e.name}KeyFile`] = personalKeyFile(e);
  }
  return out;
}
