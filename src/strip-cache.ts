import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { FrameSelection } from "./render.js";
import { reusableSegment, saveSegmentReceipt } from "./render-inputs.js";
import { fileDigest } from "./delivery.js";
import { selfHash } from "./self-hash.js";
import { fontFaceCss } from "./fonts.js";
import type { SampleObject } from "./scene-browser.js";

const hash = (body: string | Buffer) => createHash("sha256").update(body).digest("hex");
let renderer: string | undefined;

/** Recheck the browser's actual responses once per scene, including nested file: dependencies.
 * A cache hit restores clean pixels and their geometry together. The sheet is always re-planned. */
export async function frameCache(cache: string, root: string, pass: FrameSelection, visual: object,
  theme: Record<string,string>, video?: string) {
  const dir = resolve(cache, "strip");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const scene = hash(JSON.stringify([renderer ??= selfHash(), pass.browser.version(), visual,
    fontFaceCss(theme), video && await fileDigest(video)]));
  const receipts = (frame: number) => resolve(dir, scene + "-" + frame + ".inputs.json");
  const digests = new Map<string,string>();
  return {
    // Cached samples still depend on every local file rechecked by reusableSegment.
    inputs: () => digests.keys(),
    read(frame: number, file: string) {
      const key = reusableSegment(receipts(frame), root, digests);
      if (!key) return false;
      let entry: { png: string; objects: SampleObject[] };
      try {
        const body = readFileSync(resolve(dir, key + ".json"), "utf8");
        if (hash(body).slice(0, 32) !== key) return false;
        entry = JSON.parse(body);
      } catch { return false; }
      writeFileSync(file, Buffer.from(entry.png, "base64"));
      pass.objects.set(frame, entry.objects);
      return true;
    },
    save(frame: number, file: string) {
      // Frozen video HTML only embeds the already fingerprinted source frame.
      const inputs = video ? [] : pass.inputs;
      if (!video && (!inputs.length || inputs.some(input => !input.digest))) return;
      const body = JSON.stringify({ png: readFileSync(file).toString("base64"), objects: pass.objects.get(frame) ?? [] });
      const key = hash(body).slice(0, 32);
      const target = resolve(dir, key + ".json");
      const temp = target + "." + randomUUID() + ".part";
      writeFileSync(temp, body, { mode: 0o600 });
      renameSync(temp, target);
      saveSegmentReceipt(receipts(frame), key, inputs);
    },
  };
}
