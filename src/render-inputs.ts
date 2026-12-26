import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright";

export interface RenderInput { path: string; digest: string | null }
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Responses belong to the same context, clock, frames and viewport as the screenshot. */
export function recordRenderInputs(page: Page, root: string): () => Promise<RenderInput[]> {
  const pending: Array<Promise<RenderInput>> = [];
  page.on("response", response => {
    if (!response.url().startsWith("file:")) return;
    const path = relative(root, fileURLToPath(response.url()));
    pending.push(response.body().then(bytes => ({ path, digest: hash(bytes) }), () => ({ path, digest: null })));
  });
  page.on("requestfailed", request => {
    if (request.url().startsWith("file:"))
      pending.push(Promise.resolve({ path: relative(root, fileURLToPath(request.url())), digest: null }));
  });
  return () => Promise.all(pending);
}

interface SegmentReceipt { key: string; inputs: RenderInput[] }
export function reusableSegment(file: string, root: string, digests = new Map<string,string>()): string | undefined {
  if (!existsSync(file)) return undefined;
  let receipt: SegmentReceipt;
  try {
    receipt = JSON.parse(readFileSync(file, "utf8")) as SegmentReceipt;
    if (!/^[a-f0-9]{32}$/.test(receipt.key) || !Array.isArray(receipt.inputs)) return undefined;
    for (const input of receipt.inputs) {
      const path = resolve(root, input.path);
      if (!digests.has(path)) digests.set(path, hash(readFileSync(path)));
      if (!input.digest || digests.get(path) !== input.digest) return undefined;
    }
  } catch { return undefined; }
  return receipt.key;
}

export function saveSegmentReceipt(file: string, key: string, inputs: RenderInput[]): void {
  // Conflicting responses for one path deliberately make this rendering ineligible for reuse.
  const paths = new Map<string, string | null>();
  for (const input of inputs) {
    if (paths.has(input.path) && paths.get(input.path) !== input.digest) paths.set(input.path, null);
    else paths.set(input.path, input.digest);
  }
  const receipt: SegmentReceipt = { key, inputs: [...paths].map(([path, digest]) => ({ path, digest })) };
  const temp = file + "." + randomUUID() + ".part";
  writeFileSync(temp, JSON.stringify(receipt));
  renameSync(temp, file);
}
