// Load as the child's ESM loader. Only the transport is replaced, including in build.js.
import { EventEmitter } from "node:events";
import { appendFileSync } from "node:fs";
import type { ResolveHook } from "node:module";

export const resolve: ResolveHook = (specifier, context, next) => specifier === "ws"
  ? { shortCircuit: true, url: import.meta.url } : next(specifier, context);

// Finish one event-loop turn's requests in reverse order, without a clock race.
const batch:Array<()=>void>=[];

// A 300 Hz reference tone peaks at the sample points checked by the batch tests.
function samplesForTest(size:number,level:number) {
  const pcm=Buffer.alloc(size);
  for(let i=0;i<size;i+=2)pcm.writeInt16LE(Math.round(level*Math.cos(Math.PI*300*i/24000)),i);
  return pcm;
}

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
        const samples=samplesForTest(12000*(text.charCodeAt(0)-64),257*(text.charCodeAt(0)-64));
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
    let amplitude=mode==="silence"?0:257;
    if(mode==="echo"){
      // Each take has a signal. After mixing, only the loud take is still clear.
      amplitude=JSON.parse(body).response.input[0].content[0].text==="One."?220:28000;
    }
    if(["tone","missing","answer","extra"].includes(mode??""))amplitude=6000;
    const samples = samplesForTest(24000,amplitude);
    if(mode==="step")for(let i=0;i<samples.length;i+=2)samples.writeInt16LE(i<16800?257:-257,i);
    const delta = samples.toString("base64");
    switch (JSON.parse(body).type) {
      case "session.start": {
        const session=JSON.parse(body).session;
        if(mode==="wrong-voice")session.audio.output.voice="marin";
        return event("session.started",{session});
      }
      case "session.instructions.append":
        return event("session.instructions.appended",{client_event_id:JSON.parse(body).event_id});
      case "session.input_audio.append":
        if (mode==="empty") return event("session.closed",{reason:"connection_lost"});
        if (mode==="broken") return event("session.output_audio.delta",{delta:"Xx=="});
        if (mode==="rejected") return event("error",{error:{message:"sk-private-rejected-voice_example"}});
        if (["silence","prompted","silent-words","noise"].includes(mode??"")) {
          const zeros=Buffer.alloc(4800);
          if (mode==="noise") zeros[0]=1;
          if (mode==="silent-words") event("session.output_transcript.delta",{delta:"Как дела?"});
          for(let i=0;i<(mode==="prompted"?52:120);i++)
            event("session.output_audio.delta",{delta:zeros.toString("base64")});
          if (mode!=="prompted")return;
        }
        event("session.output_audio.delta",{delta:Buffer.alloc(24000).toString("base64")});
        if(mode!=="missing"&&mode!=="step")event("session.output_transcript.delta",{delta:"Как"});
        event("session.output_audio.delta",{delta});
        if(mode==="step")for(let i=0;i<3;i++)event("session.output_audio.delta",{delta});
        if (mode === "disconnect") return this.emit("close");
        if(mode!=="missing"&&mode!=="step")event("session.output_transcript.delta",{delta:mode === "answer" ? " погода?" : " дела?"});
        return event("session.output_audio.delta",{delta:Buffer.alloc(200000).toString("base64")});
      case "session.close":
        if(mode==="extra")event("session.output_transcript.delta",{delta:" Ещё."});
        if(mode==="lost-close")return this.emit("close");
        return event("session.closed",{reason:mode==="interrupted"?"content":"close_requested",usage:{seconds:mode==="silence"?12:5}});
    }
    if (mode!=="empty") event("response.output_audio.delta", { delta });
    if (mode==="disconnect") event("response.output_audio_transcript.delta",{delta:"Всё"});
    if (mode === "disconnect") return this.emit("close");
    if (mode!=="empty") event("response.output_audio.delta", { delta });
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
