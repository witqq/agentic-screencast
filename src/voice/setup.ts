import { randomBytes } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import { langOf } from "../msg.js";
import { credentialOf, personalKey, validKey } from "./credentials.js";
import { setupPage } from "./setup-page.js";
import type { VoiceEngine } from "./types.js";

const minutes = 15;
const maxBody = 8192;
const headers = {
  "Cache-Control": "no-store",
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "Connection": "close",
};

/** У каждого запуска один секретный адрес. Ждём завершения запроса и закрытия всех соединений. */
export async function setupVoice(engine: VoiceEngine, port = 3727): Promise<void> {
  const lang = langOf();
  const ru = lang === "ru";
  const credential = credentialOf(engine);
  const store = personalKey(engine);
  const page = { lang, credential, path: store.path, exists: store.exists, minutes };
  const form = setupPage(page, "form");
  const path = "/" + randomBytes(32).toString("hex");
  await new Promise<void>((resolve, reject) => {
    let host: string;
    let timer: NodeJS.Timeout;
    let stopped = false;
    function stop(error?: unknown, res?: ServerResponse) {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      server.close(() => error ? reject(error) : resolve());
      // Дать браузеру получить страницу результата, затем оборвать даже незаконченные POST.
      if (res) res.once("close", () => server.closeAllConnections());
      else server.closeAllConnections();
    }

    const server = createServer((req, res) => {
      const reply = (code: number, body = "") => { res.writeHead(code, headers).end(body); };
      if (stopped || req.url !== path || req.headers.host !== host || req.headersDistinct.host?.length !== 1) {
        return reply(404);
      }
      if (req.method === "GET") return reply(200, form);
      if (req.method !== "POST") return reply(405);
      if (req.headers.origin !== `http://${host}`) return reply(403);
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
        return reply(415);
      }
      if (Number(req.headers["content-length"]) > maxBody) return reply(413);
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= maxBody) chunks.push(chunk);
        else if (!res.writableEnded) reply(413);
      });
      req.on("end", () => {
        if (stopped || res.writableEnded || res.destroyed) return;
        const fields = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
        if (fields.size === 1 && fields.get("cancel") === "yes") {
          stop(undefined, res);
          console.log(ru ? "Настройка отменена." : "Setup cancelled.");
          return reply(200, setupPage(page, "cancelled"));
        }
        const key = fields.get("key")?.trim() ?? "";
        const replace = fields.get("replace") === "yes";
        if (!validKey(key) || fields.size !== (replace ? 2 : 1)) return reply(400, setupPage(page, "invalid"));
        if (store.exists && !replace) return reply(409, setupPage(page, "confirm"));
        try {
          store.save(key, replace);
        } catch (error) {
          stop(error, res);
          return reply(500, setupPage(page, "failed"));
        }
        stop(undefined, res);
        console.log(ru ? `Ключ сохранён в ${store.path}.` : `Key saved in ${store.path}.`);
        reply(200, setupPage(page, "saved"));
      });
    });
    server.once("error", error => stop(error));
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return stop(new Error("Missing loopback address"));
      host = `127.0.0.1:${address.port}`;
      timer = setTimeout(() => stop(new Error(ru ? "Время настройки истекло." : "Setup timed out.")), minutes * 60_000);
      console.log(ru ? `Откройте на этом компьютере в течение ${minutes} минут. Остановить можно через Ctrl+C.`
        : `Open on this computer within ${minutes} minutes. Press Ctrl+C to stop.`);
      console.log(`http://${host}${path}`);
    });
  });
}
