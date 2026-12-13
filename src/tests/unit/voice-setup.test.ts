import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../agentic-screencast.js", import.meta.url));
const posix = { skip: process.platform === "win32", timeout: 15_000 };

function workspace(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "sc-voice-setup-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "agentic-screencast");
  function start(engine: string, lang = "en") {
    const child = spawn(process.execPath, [cli, "voices", "--setup", engine, "--port", "0"], {
      cwd: home, env: { ...process.env, HOME: home, AGENTIC_SCREENCAST_LANG: lang },
    });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    let output = "";
    child.stdout.on("data", data => { output += data; });
    child.stderr.on("data", data => { output += data; });
    const done = once(child, "close").then(([code]) => ({ code, output }));
    async function address() {
      for await (const line of createInterface({ input: child.stdout })) {
        if (line.startsWith("http://")) return new URL(line);
      }
      throw new Error(`Setup exited before listening. ${output}`);
    }
    return { address, done };
  }
  return { home, dir, file: join(dir, "openai.key"), start };
}

function send(url: URL, body?: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; text: string }>((resolve, reject) => {
    const req = request(url, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: url.origin, "Content-Type": "application/x-www-form-urlencoded", ...headers },
    }, res => {
      let text = "";
      res.setEncoding("utf8").on("data", chunk => { text += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("only the local one-time form can save a private key, then even pending connections close", posix, async t => {
  const w = workspace(t);
  const paths = JSON.parse(execFileSync(process.execPath, [cli, "paths"], {
    cwd: w.home, encoding: "utf8", env: { HOME: w.home, AGENTIC_SCREENCAST_HOME: join(w.home, "film") },
  }));
  assert.equal(paths.openaiKeyFile, w.file);
  assert.equal(paths.speechkitKeyFile, join(w.dir, "speechkit.key"));
  assert.equal(existsSync(w.dir), false);
  const session = w.start("openai");
  const url = await session.address();
  assert.equal(url.hostname, "127.0.0.1");
  const form = await send(url);
  assert.equal(form.status, 200);
  assert.match(form.text, /type="password"/);
  assert.match(form.text, /OPENAI_API_KEY/);
  assert.equal(form.headers["cache-control"], "no-store");
  assert.equal(form.headers["access-control-allow-origin"], undefined);
  const key = "fictional+secret/abc=";
  const body = new URLSearchParams({ key }).toString();
  assert.equal((await send(new URL("/", url), body)).status, 404);
  assert.equal((await send(url, body, { Host: "other.example" })).status, 404);
  assert.equal((await send(url, body, { Origin: "https://other.example" })).status, 403);
  assert.equal((await send(url, body, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await send(url, "key=" + "a".repeat(9000))).status, 413);
  assert.equal((await send(url, body + "&key=duplicate")).status, 400);
  assert.equal((await send(url, "key=x%0Ay")).status, 400);
  assert.equal(existsSync(w.dir), false);

  const pending = connect(Number(url.port), url.hostname);
  t.after(() => { pending.destroy(); });
  await once(pending, "connect");
  const closed = once(pending, "close");
  pending.write(`POST ${url.pathname} HTTP/1.1\r\nHost: ${url.host}\r\nOrigin: ${url.origin}\r\n`
    + "Content-Type: application/x-www-form-urlencoded\r\nContent-Length: 100\r\n\r\nkey=unfinished");
  const response = await send(url, body);
  assert.equal(response.status, 200);
  await closed;
  const result = await session.done;
  assert.equal(result.code, 0, result.output);
  assert.doesNotMatch(response.text + result.output, /fictional/);
  assert.deepEqual(readdirSync(w.dir), ["openai.key"]);
  assert.equal(readFileSync(w.file, "utf8"), key);
  assert.equal(statSync(w.dir).mode & 0o777, 0o700);
  assert.equal(statSync(w.file).mode & 0o777, 0o600);
  await assert.rejects(send(url, "key=again"), { code: "ECONNREFUSED" });
});

test("replacement needs confirmation and cancellation preserves the previous key", posix, async t => {
  const w = workspace(t);
  mkdirSync(w.dir, { recursive: true, mode: 0o700 });
  writeFileSync(w.file, "prior-key", { mode: 0o600 });
  const session = w.start("openai", "ru");
  const url = await session.address();
  const form = await send(url);
  assert.match(form.text, /Заменить сохранённый ключ/);
  assert.doesNotMatch(form.text, /prior-key/);
  assert.equal((await send(url, "key=second")).status, 409);
  assert.equal((await send(url, "cancel=yes")).status, 200);
  assert.equal((await session.done).code, 0);
  assert.equal(readFileSync(w.file, "utf8"), "prior-key");
  const next = w.start("openai");
  const newUrl = await next.address();
  assert.notEqual(newUrl.pathname, url.pathname);
  assert.equal((await send(newUrl, "key=second&replace=yes")).status, 200);
  assert.equal((await next.done).code, 0);
  assert.equal(readFileSync(w.file, "utf8"), "second");
});

test("unsafe paths are rejected both at startup and when swapped under the form", posix, async t => {
  const w = workspace(t);
  const other = join(w.home, "other");
  writeFileSync(other, "untouched", { mode: 0o600 });
  const session = w.start("openai");
  const url = await session.address();
  mkdirSync(w.dir, { recursive: true, mode: 0o700 });
  symlinkSync(other, w.file);
  assert.equal((await send(url, "key=forbidden&replace=yes")).status, 500);
  assert.equal((await session.done).code, 1);
  assert.equal(readFileSync(other, "utf8"), "untouched");
  chmodSync(w.dir, 0o755);
  const rejected = await w.start("speechkit").done;
  assert.equal(rejected.code, 1);
  assert.match(rejected.output, /0700/);
});
