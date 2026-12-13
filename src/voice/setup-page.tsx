import { renderToStaticMarkup } from "react-dom/server";
import type { Lang } from "../msg.js";
import { resolveTheme } from "../theme.js";
import type { VoiceEngine } from "./types.js";

const theme = resolveTheme("midnight", undefined, "light");
const style = `
:root { ${Object.entries(theme).map(([k, v]) => k + ":" + v).join(";")} }
* { box-sizing: border-box }
body { margin: 0; min-height: 100svh; display: grid; place-items: center; padding: var(--space-l) var(--space-s);
  background: var(--bg); color: var(--ink); font: 16px/1.5 var(--sans) }
main { width: min(100%, 620px); min-width: 0; padding: var(--space-2xl);
  border: var(--hairline) solid var(--line); border-radius: var(--radius-xl); background: var(--card); box-shadow: var(--shadow-3) }
@media (max-width: 600px) { main { padding: var(--space-m) } }
header, .actions, .confirm { display: flex; align-items: center; gap: 12px }
header { font-weight: 650; color: var(--acc); font-size: 15px }
svg { width: 36px; height: 36px }
h1 { margin: 22px 0 12px; font-size: clamp(26px, 5vw, 34px); line-height: 1.15; letter-spacing: -.03em }
p { margin: 10px 0; color: var(--body) }
a { color: var(--acc); text-underline-offset: 3px; font-weight: 600 }
label { display: block; margin-top: 24px; font-weight: 650 }
input[type=password] { display: block; width: 100%; margin-top: 7px; padding: var(--space-s);
  border-radius: var(--radius-sm); border: var(--hairline) solid var(--mut); font: inherit }
:focus-visible { outline: var(--rule-size) solid var(--acc); outline-offset: 3px }
.confirm { font-weight: 500; margin: 14px 0 0 }
.confirm input { width: 20px; height: 20px; margin: 0; accent-color: var(--acc) }
aside, footer { font-size: 14px; color: var(--body) }
code { overflow-wrap: anywhere; color: var(--ink); font: 14px var(--mono) }
.actions { margin: 22px 0; flex-wrap: wrap }
button { font: inherit; font-weight: 600; cursor: pointer; border: none; border-radius: var(--radius-sm);
  color: var(--sc-badge-ink); background: var(--acc); padding: var(--space-s) var(--space-m) }
button:hover { background: color-mix(in srgb, var(--acc) 75%, var(--ink)) }
.cancel { color: var(--ink); background: var(--bg) }
.cancel:hover { background: var(--line) }
footer { border-top: var(--hairline) solid var(--line); padding-top: var(--space-m) }
[role=alert] { color: var(--bad); font-weight: 600 }
`;

interface Page {
  lang: Lang;
  credential: NonNullable<VoiceEngine["credential"]>;
  path: string;
  exists: boolean;
  minutes: number;
}

type State = "form" | "invalid" | "confirm" | "saved" | "cancelled" | "failed";

/** Только статическая разметка. У формы отмены нет доступа к полю ключа. */
export function setupPage({ lang, credential, path, exists, minutes }: Page, state: State): string {
  const { label, url, guide, env } = credential;
  if (new URL(url).protocol !== "https:") throw new Error("Expected an HTTPS provider URL");
  const ru = lang === "ru";
  const done = state === "saved" || state === "cancelled" || state === "failed";
  const title = state === "saved" ? (ru ? "Ключ сохранён" : "Key saved")
    : state === "cancelled" ? (ru ? "Настройка отменена" : "Setup cancelled")
    : state === "failed" ? (ru ? "Не удалось сохранить ключ" : "Could not save the key")
    : (ru ? `Озвучка через ${label}` : `Narration with ${label}`);
  return "<!doctype html>" + renderToStaticMarkup(<html lang={lang}>
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{`${title} · Agentic Screencast`}</title>
      <style>{style}</style>
    </head>
    <body><main>
      <header>
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <rect width="36" height="36" rx="10" fill="currentColor" />
          <path d="M8 16v4m5-9v14m5-18v22m5-16v10m5-7v4" stroke="var(--sc-badge-ink)" strokeWidth="var(--rule-size)" strokeLinecap="round" />
        </svg>
        Agentic Screencast
      </header>
      <h1>{title}</h1>
      {done ? <>
        {state === "saved" && <p>{label} · <code>{path}</code><br />
          {ru ? "Доступ к API не проверялся. Озвучка не запускалась." : "API access was not tested. No audio was generated."}</p>}
        {state === "failed" && <p>{ru ? "Проверьте ошибку в терминале и запустите настройку снова."
          : "Check the error in your terminal and restart setup."}</p>}
        <p>{ru ? "Локальный сервер остановлен. Можно закрыть вкладку." : "The local server has stopped. You can close this tab."}</p>
      </> : <>
        <p>{guide[lang]}</p>
        <a href={url} target="_blank" rel="noopener noreferrer">{ru ? "Получить ключ" : "Get an API key"} ↗</a>
        <form id="save" method="post" autoComplete="off">
          <label htmlFor="key">{ru ? "Ключ API" : "API key"}</label>
          <input type="password" id="key" name="key" autoComplete="off" spellCheck={false} required maxLength={2048} />
          {exists && <label className="confirm">
            <input type="checkbox" name="replace" value="yes" required />
            {ru ? "Заменить сохранённый ключ" : "Replace the saved key"}
          </label>}
          {state === "invalid" && <p role="alert">{ru ? "Вставьте один ключ без пробелов." : "Enter a single key with no spaces."}</p>}
          {state === "confirm" && <p role="alert">{ru ? "Подтвердите замену ключа." : "Confirm replacement of the key."}</p>}
        </form>
        <aside>
          <p>{ru ? "Ключ хранится без шифрования в личном файле" : "Stored as plain text in your private file"}{" "}
            <code>{path}</code> (0600).</p>
          <p>{ru ? "Сборка сначала ищет" : "Builds look for"} <code>{env}</code>{" "}
            {ru ? "в окружении, затем в .env и только потом читает этот файл."
              : "in the environment, then in .env, before using this file."}</p>
        </aside>
        <div className="actions">
          <button type="submit" form="save">{ru ? "Сохранить ключ" : "Save key"}</button>
          <form method="post"><button className="cancel" name="cancel" value="yes">{ru ? "Отмена" : "Cancel"}</button></form>
        </div>
        <footer>{ru
          ? `Сохранение не вызывает API. Синтез может быть платным. Локальный сервер остановится после сохранения, отмены или через ${minutes} минут с запуска.`
          : `Saving makes no API calls. Speech synthesis may incur charges. The local server stops on save, on cancel or ${minutes} minutes after launch.`}</footer>
      </>}
    </main></body>
  </html>);
}
