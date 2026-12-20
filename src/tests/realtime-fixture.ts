// Load as the child's ESM loader. Only the transport is replaced, including in build.js.
import { EventEmitter } from "node:events";
import { appendFileSync } from "node:fs";
import type { ResolveHook } from "node:module";

export const resolve: ResolveHook = (specifier, context, next) => specifier === "ws"
  ? { shortCircuit: true, url: import.meta.url } : next(specifier, context);

// Finish one event-loop turn's requests in reverse order, without a clock race.
const batch:Array<()=>void>=[];

export default class TestSocket extends EventEmitter {
  static OPEN = 1;
  readonly readyState = 1;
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
    if(mode==="batch"||mode==="batch-failure"){
      const text=JSON.parse(body).response.input[0].content[0].text as string;
      const finish=()=>{
        appendFileSync("requests",JSON.stringify({finish:text})+"\n");
        if(mode==="batch-failure"&&text==="B")return this.emit("close");
        const samples=Buffer.alloc(12000*(text.charCodeAt(0)-64),text.charCodeAt(0)-64);
        event("response.output_audio.delta",{delta:samples.toString("base64")});
        event("response.output_audio.done");
        event("response.output_audio_transcript.done",{transcript:text});
        event("response.done",{response:{status:"completed"}});
      };
      if(!batch.length)setImmediate(()=>{
        const reverse=batch.splice(0).reverse();
        for(const [i,complete] of reverse.entries()) {
          if(mode==="batch-failure"&&i>0)setImmediate(complete);
          else complete();
        }
      });
      batch.push(finish);
      return;
    }
    const delta = Buffer.alloc(24000, mode === "echo" ? 0 : 1).toString("base64");
    switch (JSON.parse(body).type) {
      case "session.start": {
        const session=JSON.parse(body).session;
        if(mode==="wrong-voice")session.audio.output.voice="marin";
        return event("session.started",{session});
      }
      case "session.input_audio.append":
        event("session.output_audio.delta",{delta:Buffer.alloc(24000).toString("base64")});
        if(mode!=="missing")event("session.output_transcript.delta",{delta:"Как"});
        if(mode==="tone"){
          const pcm=Buffer.alloc(24000);
          for(let i=0;i<12000;i++)pcm.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*300*i/24000)),2*i);
          event("session.output_audio.delta",{delta:pcm.toString("base64")});
        } else event("session.output_audio.delta",{delta});
        if (mode === "disconnect") return this.emit("close");
        if(mode!=="missing")event("session.output_transcript.delta",{delta:mode === "answer" ? " погода?" : " дела?"});
        return event("session.output_audio.delta",{delta:Buffer.alloc(200000).toString("base64")});
      case "session.close":
        if(mode==="extra")event("session.output_transcript.delta",{delta:" Ещё."});
        return event("session.closed",{usage:{seconds:5}});
    }
    event("response.output_audio.delta", { delta });
    if (mode === "disconnect") return this.emit("close");
    event("response.output_audio.delta", { delta });
    event("response.output_audio.done");
    if (mode !== "missing") event("response.output_audio_transcript.done", {
      transcript: mode === "echo" ? JSON.parse(body).response.input[0].content[0].text :
        mode === "answer" ? "Всё хорошо!" : mode==="fraction"?".5":"Как дела.",
    });
    event("response.done", { response: {
      status: mode === "partial" ? "incomplete" : "completed",
      usage: { input_token_details: { text_tokens: 91, cached_tokens: 0 },
        output_token_details: { audio_tokens: 20, text_tokens: 3 } },
    } });
  }

  terminate() { this.emit("close"); }
}
