import { randomUUID } from "node:crypto";
import {
  closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync, type Stats,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { langOf } from "../msg.js";
import { envKey, envValue } from "./env.js";
import type { VoiceEngine } from "./types.js";

export function credentialOf(engine: VoiceEngine) {
  if (!engine.credential || !/^[a-z][a-z0-9_-]*$/.test(engine.name)) {
    throw new Error(langOf() === "ru" ? "Этот движок не поддерживает локальный ввод ключа."
      : "This engine does not support local key setup.");
  }
  return engine.credential;
}

export const validKey = (key: string): boolean => /^[!-~]{1,2048}$/.test(key);

export function personalKeyFile(engine: VoiceEngine) {
  credentialOf(engine);
  return join(homedir(), ".config", "agentic-screencast", `${engine.name}.key`);
}

/** Ничего не создаём при чтении, показе формы или отмене. */
export function personalKey(engine: VoiceEngine) {
  const { env } = credentialOf(engine);
  const ru = langOf() === "ru";
  if (process.platform === "win32") throw new Error(ru
    ? `В Windows задайте ключ через переменную окружения ${env}.`
    : `On Windows, set the ${env} environment variable.`);
  const home = homedir();
  const file = personalKeyFile(engine);
  const dir = dirname(file);
  const config = dirname(dir);
  const path = "~" + file.slice(home.length);
  const unsafe = new Error(ru
    ? `Проверьте владельца и права доступа к ${path}. Для каталога нужны права 0700, для файла 0600. Симлинки запрещены.`
    : `Check ownership and permissions for ${path}. Use 0700 for the directory, 0600 for the file and no symlinks.`);
  function checkFile(stat: Stats) {
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid!() || (stat.mode & 0o777) !== 0o600) throw unsafe;
  }
  function inspect(create: boolean) {
    if (!isAbsolute(home)) throw unsafe;
    for (const parent of [home, config, dir]) {
      if (create && parent !== home) mkdirSync(parent, { recursive: true, mode: 0o700 });
      const st = lstatSync(parent, { throwIfNoEntry: false });
      if (!st && !create) return undefined;
      if (!st?.isDirectory() || st.uid !== process.getuid!() || (st.mode & 0o022)
        || (parent === dir && (st.mode & 0o777) !== 0o700)) throw unsafe;
    }
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat) checkFile(stat);
    return stat;
  }
  const previous = inspect(false);
  return {
    path,
    exists: !!previous,
    read() {
      if (!previous) return undefined;
      const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        checkFile(stat);
        if (stat.size > 2050) throw unsafe;
        const key = readFileSync(fd, "utf8").trim();
        if (!validKey(key)) throw new Error(ru ? `Неверный формат ключа в ${path}.` : `Invalid key format in ${path}.`);
        return key;
      } finally { closeSync(fd); }
    },
    save(key: string, replace: boolean) {
      if (!validKey(key) || (!!previous && !replace)) throw unsafe;
      const current = inspect(true);
      if (previous?.ino !== current?.ino || previous?.ctimeMs !== current?.ctimeMs) {
        throw new Error(ru ? "Файл ключа изменился. Откройте настройку заново."
          : "The key file changed. Restart setup.");
      }
      const temp = join(dir, `.${randomUUID()}.tmp`);
      const fd = openSync(temp, "wx", 0o600);
      let renamed = false;
      try {
        try { writeFileSync(fd, key); } finally { closeSync(fd); }
        // Первая запись не может затереть файл, появившийся после проверки.
        if (previous) { renameSync(temp, file); renamed = true; }
        else linkSync(temp, file);
      } finally { if (!renamed) unlinkSync(temp); }
    },
  };
}

/** Личный ключ читается только для запроса провайдера и не попадает в окружение сборки. */
export function providerKey(engine: VoiceEngine, keyEnv?: string): string {
  if (keyEnv !== undefined) return envKey(keyEnv);
  const { env } = credentialOf(engine);
  const key = envValue(env) ?? personalKey(engine).read();
  if (key !== undefined) return key;
  const command = `agentic-screencast voices --setup ${engine.name}`;
  throw new Error(langOf() === "ru" ? `Нет ключа. Запустите ${command} или задайте ${env}.`
    : `No key. Run ${command} or set ${env}.`);
}
