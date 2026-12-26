/** Development tools for authors of trusted extensions. No authoring knowledge or story workflow. */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
import { generateFrom } from "./generate.js";

/** Inspect every visible code block in a trusted, standalone HTML page. */
export async function checkCodePage(file:string) {
  const {chromium} = await import("playwright");
  const {observePage} = await import("./frame-observation.js");
  const {codeBlockStyleProblem} = await import("./handover.js");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(resolve(file)).href);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const blocks = page.locator("pre code, pre.code, [data-sc-code]");
    const results = [];
    for (const el of await blocks.all()) {
      if (!await el.isVisible()) continue;
      await el.scrollIntoViewIfNeeded();
      await el.evaluate(node => node.setAttribute("data-sc-style-probe",""));
      const sample = await observePage(page);
      results.push(...sample.codeStyles.filter(block=>block.probed));
      await el.evaluate(node => node.removeAttribute("data-sc-style-probe"));
    }
    const passed = results.length > 0 && !results.some(codeBlockStyleProblem);
    return {blocks:results,passed};
  } finally { await browser.close(); }
}

export { inspectTrack, type TrackExpectation, type TrackFinding } from "./strip-observation.js";

function inspect(name:string,args:string[]) {
  const result = spawnSync(process.execPath,[fileURLToPath(new URL(name+".js",import.meta.url)),...args],
    {encoding:"utf8",maxBuffer:32*1024*1024});
  if (result.error) throw result.error;
  return {ok:result.status===0,output:result.stdout,diagnostics:result.stderr};
}

export const checkOrder = (story:string) => inspect("order-check",[generateFrom(story).pitchFile]);
export const checkFrames = (story:string) => inspect("slide-check",[generateFrom(story).pitchFile]);
export const checkProvider = (command:string) => inspect("provider-check",[command]);
/** Executes the supplied program including real synthesis. Authorize the program and cost first. */
export function checkVoice(command:string,authorized:boolean) {
  if (!authorized || !command.trim()) throw new Error("Authorize the voice program and synthesis before testing.");
  return inspect("voice-check",[command]);
}
