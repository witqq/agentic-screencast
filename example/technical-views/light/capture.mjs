import { recordTake } from "agentic-screencast/capture";
import { fileURLToPath } from "node:url";

const url = new URL("model.html", import.meta.url);
await recordTake({
  output: fileURLToPath(new URL("light.webm", import.meta.url)),
  viewport: { width: 1280, height: 720 },
  prepare: async page => {
    await page.goto(url.href);
    await page.getByText("Тень при 30° · 1,73 м").waitFor();
  }
}, async take => {
  take.mark("ready");
  const button = take.page.getByRole("button", { name: "45°", exact: true });
  await take.withFocus(button, async () => {
    await take.click(button, { until: take.page.getByText("Тень при 45° · 1,00 м") });
  }, { scale: 1.2, hold: 0.6 });
  take.mark("result");
  await take.page.getByText("Тень при 45° · 1,00 м").waitFor();
});
