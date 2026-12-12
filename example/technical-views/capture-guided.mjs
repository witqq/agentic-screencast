import { fileURLToPath } from "node:url";
import { recordTake } from "agentic-screencast/capture";

const url = new URL("guided-interface.html", import.meta.url);
const output = process.argv[2] ?? fileURLToPath(new URL("guided-take.webm", import.meta.url));
await recordTake({
  output,
  viewport: { width: 1280, height: 720 },
  prepare: async (page) => {
    await page.goto(url.href);
    await page.getByRole("button", { name: "Compare" }).waitFor();
  },
}, async (take) => {
  take.mark("ready");
  const button = take.page.getByRole("button", { name: "Compare" });
  await take.withFocus(button, async () => {
    await take.click(button, { until: take.page.getByText("Prior: 12 · Current: 0") });
    take.mark("result");
  }, { scale: 1.2, hold: 0.85 });
});
