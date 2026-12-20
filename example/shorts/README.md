# Follow a subject under a fixed title

This Node.js example uses [the footage API](../../docs/reference.md#composing-local-footage-in-nodejs) and a Canvas 2D implementation supplied by the caller. The adjacent `compose.mjs` re-exports the same `compose` function.

In a private project with `agentic-screencast` and `@napi-rs/canvas` installed locally, save the code as `short.mjs`. Supply a 9:16 `input.mp4` with four seconds of video starting at container time zero. Replace the sample observations with the centre and size of your subject as fractions of the source frame. Run `node short.mjs`.

```js
import { createCanvas } from "@napi-rs/canvas";
import { compose, followSubject, paintFrame, poseAt, readFrames } from "agentic-screencast/footage";

const width = 540, height = 960, fps = 25;
const shot = { width, height, fps, from: 0, to: 4, seconds: 4, count: 100 };
const view = { width, height, background: "#141923" };
const keys = followSubject([
  { t: 1, x: 0.3, y: 0.5, w: 0.32, h: 0.32 },
  { t: 3, x: 0.7, y: 0.5, w: 0.32, h: 0.32 },
], shot);

async function* frames() {
  const source = createCanvas(width, height);
  const raw = source.getContext("2d");
  const pixels = raw.createImageData(width, height);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  let i = 0;
  for await (const frame of readFrames("input.mp4", shot)) {
    pixels.data.set(frame);
    raw.putImageData(pixels, 0, 0);
    const pose = poseAt(keys, shot.from + i++ / fps);
    paintFrame(ctx, source, pose, view, [
      layer => {
        layer.fillStyle = "rgba(0, 0, 0, 0.6)";
        layer.fillRect(0, 0, width, 96);
      },
      layer => {
        layer.fillStyle = "white";
        layer.font = "bold 32px sans-serif";
        layer.fillText("In motion", 28, 60);
      },
    ]);
    yield Buffer.from(canvas.data());
  }
}

console.log(await compose({
  width, height, fps, frames: frames(), total: shot.seconds,
  scratch: ".", output: "short.mp4", sound: { speech: [], beats: [], sfx: [] },
}));
```

In `short.mp4` check the wide opening, the pan between seconds one and three, and the return to the full frame. The title should stay fixed. The soundtrack is silent. Choose another output path for a second cut.
