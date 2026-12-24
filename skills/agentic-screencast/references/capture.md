# Record real browser actions without timing or frame coordinates

import { recordTake } from "agentic-screencast/capture";

await recordTake({
  output: "captures/run.webm",
  prepare: async (page, context) => {
    // Authenticate here, before the recording starts, if needed.
    await page.goto("https://your-app.example/run");
  },
}, async (take) => {
  await take.withFocusCard(take.page.getByRole("tab", { name: "Graph" }),
    { title: "The route is visible here", body: "This view reveals the links.",
      reveal: "type", motion: "glide" },
    async () => take.click(take.page.getByRole("tab", { name: "Graph" })));
  await take.type(take.page.getByLabel("Search"), "example");
});

take.click/hover/type/press/drag/range work on Playwright locators. They
auto-wait, scroll, move the visible cursor and pace the recording. The
cursor travels on a gentle curve, leans a little as it moves, and takes the
shape of the element under it — a hand over a link or a button with
cursor:pointer, a text cursor over a field, an open hand over what is
dragged. Long trips show intermediate pointer positions, typing enters
visible characters at a readable pace, and a drag's real pointer path is
saved with the take. A click is drawn by the actual pointerdown event, so
it cannot lead the UI: the cursor dips and bounces. The take's click option
chooses "ripple" (default), "spot" (a soft light) or "echo" (two ripples).
withFocusCard(locator, card, action) places the explanation next to the
control while the real action runs; no authored card coordinates are needed.
Cards can use reveal:"type" and motion:"rise"|"pop"|"glide".
Use { until: locator } when an action reveals an asynchronous result, and
take.waitFor(locator) to wait for one without an action. take.card(card)
shows a card over the live page for its reading time; take.withCard(card,
action) keeps it up while real actions run under it (position: corners or
center; near-focus needs withFocusCard).
take.range(rangeLocator, 0.75) means 75% of its own track, not screen pixels.
take.type refuses password fields: log in during prepare, outside capture.
A canvas or a map under a layer that intercepts the pointer (Playwright:
"element intercepts pointer events"): take.click(canvas, { force: true })
or take.clickAt(260, 150, { target: canvas }) moves the cursor there and
delivers the click to the canvas itself; take.clickAt(x, y) alone clicks
that viewport point with the real mouse. Cursor, ripple and the stored
click come out as for any other click.

The take has its own camera and marks:

  await take.withFocus(take.page.getByRole("button", { name: "Save" }),
    async () => take.click(take.page.getByRole("button", { name: "Save" })),
    { scale: 1.8, hold: 1.2 });
  await take.mark("saved");
  await take.press(take.page.getByLabel("Search"), "Meta+K");

focus/unfocus/withFocus push the live page in on a locator with a real
CSS transform while the take records, and dim everything around it; the
page keeps working under the zoom. mark("name") stores the moment from the
recording's zero in run.webm.marks.json (accurate to about a tenth of a
second — mark after the action has settled); a video scene then writes
freezeAt: @saved, speed [{"at":"@saved","hold":2}] or a spotlight at
"@saved" instead of guessing seconds. press shows the keys as key caps
(showKeys: false to hide). mark("total", locator) also stores that
element's rectangle, so a mark or a focus on the video can aim at it by
name. The marks file keeps what the edit needs without measuring: the
clicks, the cursor's path ("path"), every action with its kind, start, end
and element rectangle ("actions": click, type, press, drag, range, hover)
and the marks' rectangles ("rects"), all in viewport fractions and seconds
from the recording's zero. Clicks and the cursor path survive page navigation
on that same timeline; trimming empty starting frames shifts them with the marks.
"cameraMoves" records the start and end of
focus/unfocus motion already painted into the take, so the source check does not mistake
that motion for navigation. autoZoom: true on the video scene pushes the
camera in at the actions, like Screen Studio: actions close in time and
place (a click on a field, the typing, the choice in the list it opened)
are one push-in on their common area with a margin, typing holds it until
the text is typed, and a far or later action gets its own push-in; close
push-ins travel to each other without the overview. {"hold":1.2,"size":0.36,
"scale":1.8} tune the hold after the last action, the smallest area and a
fixed magnification (without scale the subject is fitted); a whole-viewport
action without a nearby click adds no focus. Automatic moves dim around the
specific subject without drawing a full-screen focus ring. "follow":"cursor"
lets the zoomed window follow the recorded cursor after it reaches the
focused action — it stands while the cursor stays in its middle and glides
after it when it leaves.
"follow":"cursor" on a hand-authored overlay.camera move over a take
starts following after that move, even when the pointer is outside its named
area. The browser can perform a camera move when every move of a video scene's overlay.camera, spotlight or
autoZoom names an area and none follows the cursor (no speed, freezeAt,
device, cover fit or vertical reframe on the scene). For eligible takes the build re-runs the
script that recorded the take (the marks file keeps its path, arguments and
folder) with the scene's camera, anchored to the take's marks, and uses
<take>.<scene>.cam.webm. Small text stays sharp at any push-in; an
unchanged camera never re-records, and a failed re-run falls back to the
video push-in with a live-camera warning. So keep the take script runnable
from its folder, and let it record its takes without side effects on each
run. AGENTIC_SCREENCAST_NO_LIVE_CAMERA=1 turns this off. In a vertical cut of a
landscape take, the crop also scales a small subject and follows that path;
check target and crop measurements in the delivery data.
from: @opened and to: @saved (or seconds) on a video scene play only that
piece of the take, so one take serves several scenes; inside the scene
marks, speed and still anchors use seconds from the start of the piece.
Marks and clicks outside it drop out. A numeric freezeAt counts seconds
in the trimmed clip after speed or spotlight.slow changes its timing.
freezeAt: @saved+0.25 selects the moment a quarter second after the mark
in the original take and follows that moment through trimming and retiming.
The blank frames a recording starts with are trimmed (trimStart: false to
keep them), and a page error during the take fails it with the message
instead of recording a frozen screen.

The output is WebM. Use it as file: captures/run.webm in a video scene;
then build the scenario to MP4. A runnable local example is packaged at
example/live-capture.mjs.

## Record an already open page

Prepare the tab and connect Playwright to the browser. Select the existing
`page` and pass it to `capturePage(page, { output })`. If
`page.viewportSize()` returns `null`, include `size: { width, height }` in
the options. Await `take.finish()` before disconnecting so the WebM and
its companion `.marks.json` file are saved. The caller manages the browser's
lifecycle.

When re-recording a single take, recordTake skips other takes' prepare and
action callbacks and reuses their existing files. A script that attaches
capturePage to a different take during this run will stop the re-recording.
Use one script per attached take when you want a live camera. The whole
script runs again, so keep code outside the callbacks safe to repeat.
With viewport:null pass the output size and keep the actual window stable.

A take is recorded at the page's viewport size in CSS pixels. A phone
layout needs its small CSS width, so give recordTake a scale — device pixels
per CSS pixel: recordTake({ viewport: { width: 432, height: 768 }, scale: 2.5 })
records a sharp 1080×1920 video. A context's deviceScaleFactor alone does not
enlarge the video, and a larger size: in capturePage without it puts a small
picture in a corner; with your own browser, launch Chromium with
--force-device-scale-factor=<scale> and pass size: viewport × scale. the source check
names a clip enlarged more than 1.25× to fill the frame (take-small). Record
a three-second probe first and compare source and export dimensions before
scripting the whole take (film-craft rule 55).

recordTake({ output, viewport, theme: "noir", prepare }, run) records the
cursor, clicks, key caps and focus in that theme — use the theme of the scene
that will show the take, since they are baked into its pixels; the marks file
records it and the source check names a take shown under another theme. withFocus and
focus take scale 1.2–3.

To compare response times, record each browser event at its source and call
await take.events(entries) before finish. Each entry has a unique letter-led name
(letters, digits, underscore or dash), at in browser epoch milliseconds
(performance.timeOrigin + performance.now()) and optionally rect as normalized
[x,y,width,height] in a stable viewport. The batch must fit the capture interval.
Avoid names already used by marks. Use trimStart:false to preserve early events.
The journal records event names, time marks, viewport size, recordedSize,
nativeScale and rectangles. Automatic camera re-recording is disabled when
events were imported or the encoder padded the viewport. See Compare takes by
event in docs/directed-scenes.md for the replay recipe.
