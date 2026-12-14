// Load as the child's ESM loader. Only the transport is replaced, including in build.js.
import { EventEmitter } from "node:events";
import { appendFileSync } from "node:fs";
import type { ResolveHook } from "node:module";

export const resolve: ResolveHook = (specifier, context, next) => specifier === "ws"
  ? { shortCircuit: true, url: import.meta.url } : next(specifier, context);

export default class TestSocket extends EventEmitter {
  constructor(url: string, options: { headers: Record<string, string> }) {
    super();
    const key = "test-personal-openai";
    appendFileSync("requests", JSON.stringify({
      url, authorized: options.headers.Authorization === "Bearer " + key,
      leaked: [...Object.values(process.env), ...process.argv].some(value => value?.includes(key)),
    }) + "\n");
    queueMicrotask(() => this.emit("open"));
  }

  send(body: string) {
    appendFileSync("requests", body + "\n");
    const event = (type: string, fields = {}) => this.emit("message", JSON.stringify({ type, ...fields }));
    const mode = process.env.TEST_TAKE;
    const delta = Buffer.alloc(24000, mode === "echo" ? 0 : 1).toString("base64");
    event("response.output_audio.delta", { delta });
    if (mode === "disconnect") return this.emit("close");
    event("response.output_audio.delta", { delta });
    event("response.output_audio.done");
    if (mode !== "missing") event("response.output_audio_transcript.done", {
      transcript: mode === "echo" ? JSON.parse(body).response.input[0].content[0].text : mode === "answer" ? "Всё хорошо!" : "Как дела.",
    });
    event("response.done", { response: {
      status: mode === "partial" ? "incomplete" : "completed",
      usage: { input_token_details: { text_tokens: 91, cached_tokens: 0 },
        output_token_details: { audio_tokens: 20, text_tokens: 3 } },
    } });
  }

  terminate() { this.emit("close"); }
}
