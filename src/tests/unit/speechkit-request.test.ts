import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { synthesizeOnce } from "../../voice/request.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSpeechKitRequest, speechkitPolicy } from "../../voice/speechkit-request.js";
import { voiceKey } from "../../voice/index.js";
import { BUILTIN } from "../../voice/builtin.js";
import { resolveBuildVoice } from "../../build-options.js";

test("SpeechKit rejects another provider's reserved key before transport", async t => {
  const transport = t.mock.method(globalThis, "fetch", async () => new Response("", {status: 401}));
  const before = [process.env.CLOUD_KEY, process.env.OPENAI_API_KEY];
  process.env.CLOUD_KEY = "test-cloud";
  process.env.OPENAI_API_KEY = "test-openai";
  try {
    for (const key_env of ["OPENAI_API_KEY", "openai_api_key", "OPENAI_API_KEY\0extra", "", null, ["CLOUD_KEY"]]) {
      const voice = { engine: "speechkit", name: "john", key_env };
      assert.throws(() => resolveBuildVoice(voice), /key_env/);
      await assert.rejects(async () => BUILTIN.speechkit.synth("Test", voice, "unused"), /key_env/);
    }
    assert.equal(transport.mock.callCount(), 0);
    const custom = { engine: "speechkit", name: "john", key_env: "SC_TEST_KEY" };
    assert.deepEqual(resolveBuildVoice(custom), custom);
  } finally {
    ["CLOUD_KEY", "OPENAI_API_KEY"].forEach((name, i) => {
      if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i];
    });
  }
});

const policy = { intervalMs: 1500, maxAttempts: 3 };
function harness(statuses: number[]) {
  let time = 0;
  const starts: number[] = [], waits: number[] = [];
  const send = createSpeechKitRequest({
    request: async () => { starts.push(time); time += 200; return new Response('audio', {status: statuses.shift() ?? 200}); },
    now: () => time,
    wait: async ms => { waits.push(ms); time += ms; },
  });
  return { send: () => send('https://example.test/tts', {}, policy), starts, waits };
}

test('pacing waits from completed response, serializes simultaneous calls', async () => {
  const h = harness([200, 200, 200]);
  await Promise.all([h.send(), h.send(), h.send()]);
  assert.deepEqual(h.starts, [0, 1700, 3400]);
  assert.deepEqual(h.waits, [1500, 1500]);
});

test('response body remains inside serialized request', async () => {
  let close: (() => void) | undefined;
  let enter: (() => void) | undefined;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  let calls = 0;
  const send = createSpeechKitRequest({
    request: async () => { calls++; if (calls > 1) return new Response('second');
      enter?.();
      return new Response(new ReadableStream({ start(controller) { close = () => { controller.enqueue(new TextEncoder().encode('first')); controller.close(); }; } })); },
    now: () => 0, wait: async () => {},
  });
  const a = send('https://example.test', {}, {intervalMs: 0, maxAttempts: 1});
  const b = send('https://example.test', {}, {intervalMs: 0, maxAttempts: 1});
  await entered;
  assert.equal(calls, 1);
  close?.();
  await Promise.all([a,b]);
  assert.equal(calls, 2);
});

test("unknown gateway result and interrupted success body never send another POST",async()=>{
  for (const code of [500,502,503,504]) {
    const h = harness([code,200]);
    await assert.rejects(h.send());
    assert.equal(h.starts.length,1);
    await h.send();
    assert.equal(h.starts.length,2);
  }
  let posts = 0;
  const send = createSpeechKitRequest({request:async()=>{
    posts++;
    return new Response(new ReadableStream({start(controller){controller.error(new TypeError("disconnected"));}}));
  },now:Date.now,wait:async()=>{}});
  await assert.rejects(send("https://example.test",{},policy),/disconnected/);
  assert.equal(posts,1);
});

test('permanent auth and input failures are never retried', async () => {
  for (const status of [400,401,403,404]) {
    const h = harness([status, 200]);
    await assert.rejects(h.send(), new RegExp(String(status)));
    assert.equal(h.starts.length, 1);
  }
});

test('SpeechKit does not print a credential echoed in a rejection', async () => {
  const send = createSpeechKitRequest({
    request: async () => new Response("Invalid Api-Key example-secret", {
      status: 401, headers: { "x-request-id": "example-secret" },
    }),
    now: () => 0, wait: async () => {},
  });
  await assert.rejects(send("https://example.test", { headers: { Authorization: "Api-Key example-secret" } }, policy),
    (error: Error) => error.message.includes("401") && !error.message.includes("example-secret"));
});

test('Retry-After delays admission, capped at sixty seconds', async () => {
  let time = 0, calls = 0;
  const waits: number[] = [];
  const send = createSpeechKitRequest({request: async () => ++calls === 1
    ? new Response('busy', {status: 429, headers: {'Retry-After': '120'}}) : new Response('audio'),
    now: () => time, wait: async ms => { waits.push(ms); time += ms; }});
  await send('https://example.test', {}, policy);
  assert.deepEqual(waits, [60000]);
});

test('transport settings validate without changing paid audio cache identity', () => {
  const names = ['SPEECHKIT_REQUEST_INTERVAL_MS', 'SPEECHKIT_MAX_ATTEMPTS'];
  const saved = names.map(name => process.env[name]);
  const voice = {engine: 'speechkit', name: 'kuznetsov', speed: 1.2};
  const before = voiceKey('same narration', voice, '');
  try {
    process.env.SPEECHKIT_REQUEST_INTERVAL_MS = '1500';
    process.env.SPEECHKIT_MAX_ATTEMPTS = '3';
    assert.deepEqual(speechkitPolicy(), policy);
    assert.equal(voiceKey('same narration', voice, ''), before);
    process.env.SPEECHKIT_REQUEST_INTERVAL_MS = 'NaN';
    assert.throws(speechkitPolicy, /SPEECHKIT_REQUEST_INTERVAL_MS/);
    process.env.SPEECHKIT_REQUEST_INTERVAL_MS = '0';
    process.env.SPEECHKIT_MAX_ATTEMPTS = '0';
    assert.throws(speechkitPolicy, /SPEECHKIT_MAX_ATTEMPTS/);
    assert.throws(()=>resolveBuildVoice(voice), /SPEECHKIT_MAX_ATTEMPTS/);
    process.env.SPEECHKIT_MAX_ATTEMPTS = "1";
    assert.deepEqual(resolveBuildVoice(voice),voice);
  } finally {
    names.forEach((name,i) => { const value=saved[i]; if(value===undefined) delete process.env[name]; else process.env[name]=value; });
  }
});


test('transport loss is not retried and an explicit later HTTP failure preserves request id', async () => {
  let calls = 0, time = 0;
  const send = createSpeechKitRequest({ request: async () => {
    if (++calls === 1) throw new TypeError('fetch failed');
    return new Response('stream timeout', {status: 504, headers: {'x-request-id': 'trace-123'}});
  }, now: () => time, wait: async ms => {time += ms;} });
  await assert.rejects(send('https://example.test',{},policy),/fetch failed/);
  assert.equal(calls,1);
  await assert.rejects(send('https://example.test', {}, {intervalMs: 0, maxAttempts: 2}), /504.*request-id trace-123/);
  assert.equal(calls, 2);
});

test("SpeechKit refusal permits correction, uncertain delivery locks the same request",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"sc-speechkit-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const h=harness([401,504,200]);
  const attempt=()=>synthesizeOnce(join(dir,"voice.wav"),{authorized:true},async()=>{await h.send();});
  await assert.rejects(attempt(),/HTTP 401/);
  await assert.rejects(attempt(),/HTTP 504.*--retry/);
  await assert.rejects(attempt(),/--retry/);
  assert.equal(h.starts.length,2);
});
