# Agentic Screencast reference

This is the reference of Agentic Screencast: the scenario grammar, the provider and voice-engine
contracts and the environment variables. [`README.ru.md`](../README.ru.md) is its Russian version.

[English README](../README.md) | [Russian version](../README.ru.md)

License: **GPL-3.0-or-later** (see `LICENSE`):
`ffmpeg-static` ships as a dependency and is distributed under GPL-3.0;
a weaker license would create a mismatch between the license file and what
the user actually receives on installation.

An agent studies a product, prototype, idea or piece of research, writes a scenario and
builds a video presentation for a person.
Agentic Screencast does the building: it creates slides, synthesises speech or takes
recordings, computes frames and joins them into an MP4. It suits explaining a product,
reviewing a feature, explaining an idea and a narrated presentation. The agent is responsible
for the facts, the text and checking the result; it receives the input schema and the build
reports in machine-readable form.

Ready pages are rendered at the assigned moments, and live Playwright actions
are recorded to WebM together with the cursor and the click response.
Unchanged build scenes are taken from the cache.

## One scenario

A second-level heading on its own makes a styled slide using that heading. Write the narration as prose. Prefix a line with `> ` when it might look like a field or a cue. Give a scene an explicit type for more control. Interleave motion scenes with pages, recordings, Report or slides.

```md
# Tickets
page: station.html
data:
  fare: 12

## Platform

The train arrives at six.

## counter · page
state: open

A ticket costs {{fare}} coins.
```

A trusted local page can read `window.screencast.state` and `window.screencast.data.fare` at load time. State defaults to the scene id. Override page per scene. Keep secrets out of data because page scripts receive it. Scalar placeholders work in narration, title, body, note and kicker. Indent nested values or use inline JSON. Keep named cues across translations. Preserve the beat count for positional references.

## Handing the job to an agent

It is enough to name the product or feature: the agent finds the available sources,
decides on the story and asks only about missing access or a significant choice.
You can start with the [skill](../skills/agentic-screencast/SKILL.md),
the [ready example](../example/agent-video.md) and the [agent entry point](../AGENTS.md).
Use the local `stub` when a draft needs timing without real speech.

The skill selects the [production route](workflows.md) and points to the knowledge needed for that decision. Claude Code and Codex install skills themselves,
so simply ask the agent, for example: *"Install the Agentic Screencast skill from
skills/agentic-screencast in this repository and make a one-minute film about our export with it."*

For a standalone film, revision or export check, an agent connected to Moira [verifies and runs](workflows.md#use-moira-when-connected) `moira/agentic-screencast-video` unless the caller opts out. The npm package includes its [definition](../skills/agentic-screencast/agentic-screencast-video.json) and checker. Local production works without Moira. When another workflow owns the result and needs only a recording, build or inspection, [perform the operation there](workflows.md#delegated-production).

The universal core lives in `src/`. The scenarios, snapshots, recordings and commands of a
particular film belong to the external consumer project; this repository does not store them.

## Discover tools and stage the material

Choose a reference from the [knowledge map](knowledge.md). See the [field tables](atlas.md) and [skill references](../skills/agentic-screencast/references/).

## Directed compositions and interface orientation

[Choose a drawing, capture or silent scene](knowledge.md) according to what the viewer needs to see. On `slides.compare`, pairs of short numeric measurements get the same display scale. Long descriptions remain ordinary text. The neutral tone keeps the panel theme. On a code slide the highlight keeps neighbouring lines readable. For local review and delivery follow the [production routes](workflows.md).

The [directed-scenes guide](directed-scenes.md), also printed by `docs/directed-scenes.md`, explains how to choose Report layouts, including `layers` for ownership boundaries and `swimlane` for handoffs. It covers ten actions (`reveal`, `focus`, `connect`, `trace`, `transfer`, `copy`, `replace`, `compare`, `camera`, `annotate`), with stable groups and dynamic slots. A camera hold keeps the fitted scale; an explicit pan travels across a wide target. A `report` scene binds their speech anchors to measured narration. See [which Report compiler to install](directed-scenes.md#choose-the-report-compiler) for the packaged examples and isolated models. Select a stage with `target: [data-composition-id="first-edit"]`; the shot fits that complete stage and leaves surrounding page prose outside it; use `zoom: 1` and `spotFrom: none` when the composition owns the camera. [Three worked films](../example/directed-compositions/README.md) combine the actions with existing perspective, dolly, 3D entrances and transitions.

When understanding a detail depends on its location, establish the viewport or a recognizable landmark before focusing on it. Automatic portrait conversion of a landscape page, or a capture video identified by `autoZoom` or capture marks, contains the whole source frame first and then moves smoothly to its detail. It does not postpone narration or source actions. With no focus, the overview remains. Native portrait layouts can establish their own overview. Ordinary unmarked video keeps its existing framing. The [interface example](../example/interface-overview/README.md) shows the complete sequence.

## Recording real actions

The `agentic-screencast/capture` module records real actions in the browser:
`recordTake` opens a new Playwright page, `capturePage` records a page that is already
open. Methods, options and the recording scale are in `references/capture.md`.

```js
import { recordTake } from "agentic-screencast/capture";

await recordTake({
  output: "captures/run.webm",
  prepare: async (page) => { await page.goto("https://your-app.example/run"); },
}, async (take) => {
  await take.click(take.page.getByRole("tab", { name: "Graph" }));
  await take.withFocusCard(take.page.getByRole("slider"),
    { title: "Rewinding the history", body: "The screen shows another state of the run.",
      reveal: "type", motion: "glide" },
    async () => { await take.range(take.page.getByRole("slider"), 0.75); });
});
```

Put the finished WebM in the `file:` of a video scene and build the MP4 with the usual command.
The [runnable example](../example/live-capture.mjs) works without an external site.
Short help: `references/capture.md`.

Capture writes `<take>.marks.json` beside the WebM: named moments, rectangles
of marked elements and `cameraMoves`, the intervals of focus and unfocus motion
already painted into the take. Clicks and the cursor path keep one recording timeline
across page navigation, including after empty starting frames are trimmed.
A scenario addresses a moment or element as `@name`;
`build --check` accounts for camera motion when looking for an unexplained screen change.
For repeatable recordings the marks file can also name the script that recorded the take. A camera over the
take in a video scene is then performed by the browser: the build re-runs that
script with the scene's camera anchored to the take's marks and uses the
re-recording `<take>.<scene>.cam.webm`, so small text stays sharp in a push-in;
an unchanged camera does not re-record. The conditions and the fallback are in
`references/capture.md`.

To [compare takes by event](directed-scenes.md#compare-takes-by-event), call `await take.events(entries)` with browser timestamps before finishing the take. A take with imported events or viewport padding uses the recording for camera moves. Use `timeline.take` or the `takePosition` export of `agentic-screencast/page` to map the shared source time to each clip.

## Composing local footage in Node.js

Use the ES module `agentic-screencast/footage` when your application owns the edit, subject measurements and artwork. It uses the packaged FFmpeg. For a scenario with built-in marks and captions see [Motion over real video](#motion-over-real-video).

In a private directory with the package installed locally, save this as `cut.mjs`. Supply a 16:9 `input.mp4` with at least three seconds of video starting at container time zero. Run `node cut.mjs` to write 50 frames and a silent audio track.

```js
import { compose, readFrames } from "agentic-screencast/footage";

const format = { width: 640, height: 360, fps: 25 };
const frames = readFrames("input.mp4", {
  ...format, from: 1, to: 3, seconds: 2, count: 50,
});
console.log(await compose({
  ...format, frames, total: 2, scratch: ".", output: "cut.mp4",
  sound: { speech: [], beats: [], sfx: [] },
}));
```

- **Source frames.** Iterate `readFrames(input, shot)` with `for await`. Each buffer holds one packed RGBA frame (four bytes per pixel) scaled to `width` × `height`. Preserve the source aspect ratio here. The interval `[from, to)` uses seconds from the first picture. For delayed video set `videoOffset` to its start minus the container start in seconds (default zero). Set `count = Math.round(seconds * fps)` for the output duration. A difference from `to - from` of at most half an output frame preserves source timing. Larger differences retime the shot. An incomplete frame sequence raises an error. Use only trusted local files and trusted FFmpeg colour filters in the optional `filter` string.
- **Camera.** Supply observations of one subject to `followSubject(points, { from, to, fill, maxZoom })`. Each `{ t, x, y, w, h }` has a distinct source time in seconds, a centre measured from the top left and positive extents, all spatial values in source fractions. The camera smooths isolated jumps and aims for a width share of `fill` (default 0.64) up to `maxZoom` (2.4). Without observations in the interval it stays wide. Edit the resulting `[t, x, y, zoom]` keys in increasing time order. `poseAt(keys, t)` interpolates a pose at source time. For a retimed shot, frame index `i` starts at zero and uses `t = from + i / fps * (to - from) / seconds`.
- **Layers.** Supply a Canvas 2D context and a drawable source image to `paintFrame(ctx, image, pose, { width, height, background }, layers)`. The view uses your context's drawing units. The source fits at zoom 1 and margins take the background colour. Each synchronous layer `(ctx, geometry) => void` draws in order with independent canvas state. Use fixed coordinates for titles, `geometry.x` and `geometry.y` for the on-screen focus, or `left, top, w, h` for the projected source rectangle.
- **Export.** Give `compose` an iterable or async iterable of `Math.round(total * fps)` complete RGBA buffers at even output dimensions, an existing private `scratch` directory and a new MP4 path. Optional `hits` shake the whole composition. Each takes `{ at, length, strength }`. All cue times and lengths use output seconds. Supply audio separately in `sound` with arrays `speech` (`{ wav, at }`), `beats` (`{ wav, start, end }` for ducking) and `sfx` (`{ file, at }`). Optional `music` takes `{ file, level }` with the level in dBFS. Source audio is never added automatically.

The promise resolves with frame `count`, scheduled effect times in `accents`, optional mix loudness in `mix` and decoded AAC measurements in `finish` (true peak in dBTP, integrated loudness in LUFS, and whether correction was needed). Check cue alignment and readability on the exported MP4. The library does not create a scenario build report for `review`.

## Environment variables

| Variable | What it sets | Default |
|---|---|---|
| `AGENTIC_SCREENCAST_HOME` | data directory: sound and frame cache, voice recordings, default output | `./.agentic-screencast` |
| `FFMPEG` | path to ffmpeg, if the one shipped as a dependency does not suit you | from `node_modules` |
| `OPENAI_API_KEY` | OpenAI project key with access to the selected Realtime or Live model | — |
| `AGENTIC_SCREENCAST_NO_DEFAULTS` | Set to `1` to skip personal starter choices in `new` | — |
| `AGENTIC_SCREENCAST_VOICE_JOBS` | Concurrent OpenAI recordings per build, integer 1–4 in the process environment | 1 |
| `CLOUD_KEY` | Yandex SpeechKit service account API key | — |
| `SPEECHKIT_REQUEST_INTERVAL_MS` | minimum pause after a SpeechKit response body completes, milliseconds, integer 0–60000; environment or `.env` | `0` |
| `SPEECHKIT_MAX_ATTEMPTS` | total attempts for SpeechKit HTTP 429, integer 1–5; environment or `.env` | `3` |
| `AGENTIC_SCREENCAST_LANG` | the language in which the tool talks to the person | from `LANG`, otherwise `en` |
| `LANG` | system language; used if `AGENTIC_SCREENCAST_LANG` is not set | — |
| `AGENTIC_SCREENCAST_FILM_LANG` | the scenario variant in another language; the command's `--lang ru` sets it | language of the scenario header |
| `AGENTIC_SCREENCAST_FILM_FORMAT` | the build format of a horizontal scenario with reframing; the command's `--format vertical` sets it | format of the scenario header |
| `AGENTIC_SCREENCAST_NO_LIVE_CAMERA` | `1` — a camera over a live take scales the video instead of re-recording the take with the browser performing it | the browser performs it |
| `AGENTIC_SCREENCAST_TAKE_CAMERA` | set by the build, not by hand: the camera plan a re-run take script performs in the browser (which take, where to write it, the moves anchored to marks) | not set: the script records as usual |
| `NODE_TEST_CONTEXT` | set by `node --test`; a take recorded under it does not store its script, so the build never re-runs a test file | not set |
| `AGENTIC_SCREENCAST_BARE` | `1` — build without the layer over the material (highlights, captions, cards): this way the check compares the framing of the material itself | the layer is drawn |
| `AGENTIC_SCREENCAST_JOBS` | how many scenes are drawn at once; each by its own browser from the first frame to the last, but under shared load the Chromium rasteriser may round a pixel differently (PSNR no lower than 56 dB against a one-at-a-time build), so a byte-exact rebuild uses `1`; the report field `timing` shows where the time went | a third of the cores, no more than four |
| `AGENTIC_SCREENCAST_DEBUG` | `1` — a build failure is printed with the Node stack; without it, as one line `build failed: …` that names the scene and the reason | one line |
| `AGENTIC_SCREENCAST_EMOJI_SET` | directory of an emoji image set instead of the shipped `assets/emoji` (Noto Emoji); an empty directory makes the build fail on the first emoji | the package's `assets/emoji` |

See [provider keys](#provider-keys) for lookup order, local storage and the SpeechKit `key_env` override.

Snapshot capture has no variables of its own at all: the names are given by the consumer's
settings as strings of the form `${NAME}`. An external voice engine may have as many
variables of its own as it likes — it declares them itself;
the tool does not know about them.

## Condition for frame reproducibility

Byte-for-byte identical frames are guaranteed **on a pinned browser
version**: the path to the Chromium binary is part of the build key. Updating
playwright legitimately changes the keys of all scenes: the reproducibility
conditions have changed. The versions are pinned both by the manifest and by the lock file
(`package-lock.json`), so the installation is reproducible; a divergence
is possible only on a deliberate playwright update.

## Installation

A user of the tool needs only the global installation from npm (`npm install
--global agentic-screencast`, then `npx playwright@1.66.0 install chromium`) —
as described in [README.md](../README.md). This section is for working from
source: developing the tool or running a checkout without installation.

Node.js 20+ is required. There is no Python on the working path: synthesis is done by the
voice engine, and the shipped engines run on Node. Chromium is installed by a separate
Playwright command; on Linux it may need system packages.

The source is TypeScript in `src/`; what runs is the build in `dist/`. You do not need to
build by hand: the build is hooked to `prepare`, that is, it runs on
`npm install` in the package directory and on installation from a git URL.

```bash
# 1. Node dependencies and the browser; the build runs by itself
npm install                                # installs dependencies and builds dist/
npx playwright install chromium            # ~180 MB

# 2. tell the tool where to keep the cache and output
export AGENTIC_SCREENCAST_HOME="$PWD/.agentic-screencast"

# 3. put the agentic-screencast command on PATH for agents and shells
npm link
```

Without `npm link` a checkout has no `agentic-screencast` command, and an agent following the
skill will not find it; `node dist/agentic-screencast.js` runs the same CLI.

Local free synthesis (Silero) and the intelligibility gate live
separately — they depend on torch, and that is an environment of about 600 MB.
Only those who need them should install them: `external/README.md`.

## Running

Agentic Screencast builds one local film from one Markdown file. The author chooses the story, assets, pace and style. The compiler resolves cues, prepares pages, checks targets, caches speech and matching scenes, encodes the film and reads the export.

```sh
agentic-screencast build story.md --out video.mp4
```

Read the JSON result. `ready` means the technical checks passed. `draft` means a selection, timing voice, or unresolved finding. `blocked` requires a correction before delivery. A file left by an interrupted build or a previous run is never proof of success. Keep the report, original source, material and subtitles together. A build does not establish that the viewer can follow the argument.

- Read `timeline` for the whole sequence. It separates planned moves, sampled text before encoding, and changes measured on the export. For independent reading, share viewer-facing excerpts of `audience` in order, withholding later answers. Reuse the draft reading where the meaning is unchanged. Missing observations limit the evidence. Neither file is a transcript.
- Fix the named location and repeat the same build. Reuse shared data for recurring labels. Warnings are observations. If a listed editorial exception is intentional, pass `--accept <returned-key>` with the exact returned value. Unlisted problems, missing permission and invalid exports cannot be waived.
- When cost or output settings matter, `build story.md --check` gives a read-only preview. Before sending words to a network provider obtain permission to send and spend. Only then add `--allow-paid`. Treat a request of uncertain outcome as potentially paid. Confirm usage and permission for a possible second charge before adding the returned `--retry` token. Never retry by changing the cache or rewriting a line to defeat this protection. External programs and pages must be trusted.
- A timing draft uses `voice: {"engine":"stub"}`. Use `--narration silent` with stub for a deliberately silent film. Use `--narration spoken` with a real voice for measured speech. Voice text comes from the script. A matching audio sample cannot confirm pronunciation.
- Use `--only id` for one scene or `--details` for raw technical data. `--keys-only` computes actual voice keys and may synthesize speech. It is not a cost preview.
- To inspect a saved export locally, run `agentic-screencast review video.mp4`. Supply `--source path.md` when the source differs from story.md. Select `--around id` or `--scene id` only for a local question. `--audience` omits production cues. `--json` returns the entries for an editor.

### Read an export

`agentic-screencast review film.mp4` reads a full build locally. Keep the matching source, assets, report and any exported subtitles, chapters and stills. The command rejects changed inputs and partial builds. It never synthesizes speech. Use `--scene id` for one shot or `--around id` to include its immediate neighbours. The filter narrows the output. Verified measurements are reused. On a cache miss the whole export is sampled. `--json` returns the same timeline as entries with `at`, optional `until`, `channel` and `text`. Times are absolute film seconds.

- **Source and build.** Scene names, transitions, focus cues, music and sound effects place the intended action on the verified timeline. `planned` and `planned moment` locate directed targets, camera cues and named beats using the measured timing. The timeline separates spotlight timing from moving focus. It also includes flash, shake, RGB effects and actions bound to the selected Report composition. For slides and pages marked `data-sc-page`, the build records the resolved `data-at` schedule at the first sample. A scheduled cue does not confirm visibility in the export. `take mark` uses film time after trimming and retiming, including a closing mark. These labels describe intent and stay out of the blind reading. `script only` has no confirmed recording. With `--narration spoken`, `voice script` is the prepared line for a recording with a matching signal sample. `voice match` marks the tested fragment. Neither identifies the words in the finished mix.
- **Browser samples.** Layout text, captions and overlay text are sampled before encoding. A sample can miss a short event, a cropped callout or an obstruction. There is no OCR of footage. Missing observations leave the picture unknown. Long text samples are shortened.
- **Report models.** For a `report` or a saved Report HTML `page`, look for `model` in the timeline and `screen` in the audience text. Each sample keeps up to 600 characters per local, live Report frame, separately from the page. It can include HTML and SVG text, visible numeric fields and the selected label of a closed list. Repeated text is collapsed. A gap can mark a visible model with no sampled text or the loss of previously sampled model text. Free-form and password fields, unrelated frames and words drawn on a canvas are outside this reading. Rebuild to collect missing samples from an earlier export.
- **Decoded MP4.** Picture events show near-still intervals, dark frames, abrupt changes and the centre of changed pixels in the largest sampled change of a shot. The origin is top left. A sampled pair within two overlapping shots contributes to both. The mix shows quiet intervals below −45 dB for at least 250 ms and the loudest measured 400 ms window inside each eligible shot. Silence inside music and pauses in speech are different observations.

Add `--audience` for [a blind retelling](workflows.md#read-the-cut-as-text). It keeps sampled screen words, matching recording scripts, quiet intervals and gaps. It omits production names, filenames and technical diagnostics. The material itself can still be private. Use the build status for technical acceptance.

### Reading intervals

In the `timeline` returned by a full build, `reading` shows the part of each scene outside the two adjacent transition windows. Times on the left are film seconds. An overlap uses both edges. A transition that straddles the cut splits its frames between shots. If no time remains, the entry says so. A `beat gap` marks a stretch inside the window with no scheduled beat. A shot without beats says so on the reading line itself. `outside window` lists beats partly or wholly outside the interval. They may play in full.

For an estimate before building, import `parseSource` and `visualScript` from `agentic-screencast/compiler` and read `(await visualScript(path, parseSource(path), {})).scenes`. For measured timing, pass `{film}` with the full MP4 path. Each scene's `reading` with status `known` gives `start`, `end` and `gaps` in scene seconds, and beat names in `clipped`. Estimates can change with take length, overlays and music alignment. Measured lengths use exact frame counts. Rounded report endpoints can differ by a millisecond.

An unknown estimate gives `unknown-duration`. Use `{around: id}` for context. A projection with `{scene: id}` reports `isolated` because it removes neighbours before planning. By contrast, `review film.mp4 --scene id` retains both boundaries of the verified export. Audience readings omit these notes. A gap does not prove silence, visibility, stillness or understanding. [Apply this to an explanation](directing.md#test-an-explanation-in-two-passes).

### Review a join

Use `review film.mp4 --around id` instead of `--scene id` to see the immediate shots on either side, including silent ones. Add `--audience` to keep the audience channels. Use `--json` to read the timeline as `entries`.

For join boundaries, import `parseSource` and `visualScript` from `agentic-screencast/compiler`. Use `await visualScript(path, parseSource(path), {around: id, film})` with the source path, scene ID and full MP4 path. Omit `film` for an estimate before the build.

Each entry in `joins` names the departing and incoming scenes, the incoming chapter when present and the transition. A transition kind of `none` leaves scene fades in effect. `afterLastBeat` and `beforeFirstBeat` are seconds between the beat boundaries and the respective scene edges, omitted on sides without beats. Transition time can occupy these margins. They do not measure silence inside the recordings.

With `film`, the interval from `review.start` to `review.end` in film seconds covers the last outgoing beat and the first incoming beat. A side without beats contributes its entire shot. The window includes the full transition even if the arriving line finishes earlier. `review.nextSceneStart` marks the incoming scene start, which can overlap the previous scene. A rendered transition can have its own `filmStart`. Estimates omit playback windows. This function never synthesises speech.

### Check a frame

`frames --at` accepts a fraction (`0.8` or `80%`), seconds (`2.4s`), a beat (`b2+0.3`) or a unique `@name` for a moment or take mark. Source previews account for fractional trims, `speed` and `spotlight.slow`, including in portrait. Use `--timing-from` for the actual decoded frame with transitions and film-wide layers.

`web` converts the verified SRT from the build report to a separate `.captions.vtt` track. Use `--captions edited.srt` or `--captions edited.vtt` for your own text. Chapters travel separately as `.chapters.vtt`. `--mute` omits audio from the web renditions. For a silent build use `--narration silent --voice-json '{"engine":"stub"}'`. A regular build with `audio: false` can still call the configured voice for timing and incur charges.

## How the input is organised

Choose a heading for a single scene. You can also use `new pitch --title "Your title"` in an empty directory. Add `--cinematic` for a staged HTML opening.

### Cinematic HTML and video

For a working example, run the following in a fresh directory. It tells a bakery's story with local pages and a timing stub. The film asks how much bread has to sell at half price to match the evening's usual revenue. See [Cinematic scenes](cinematic.md) or `docs/cinematic.md` for the whole field guide.

```sh
agentic-screencast new pitch --cinematic --no-defaults
agentic-screencast build --check story.md --only value
agentic-screencast frames --source story.md --scene value --at result --out price.png
agentic-screencast animatic --source story.md --scene value
```

The starter writes story.md. Choose --cinematic for motion scenes. Edit the words and the supplied HTML.

`new` reads [starter preferences](../skills/agentic-screencast/references/vertical.md#personal-starter-settings) from `~/.config/agentic-screencast/defaults.json`. Override fields with `--lang`, `--format`, `--zone`, `--captions-json` and `--voice-json`. Use `--no-defaults` for template choices. A voice preference does not grant spending permission.

Save this example as `price.md` beside the generated film. It uses the same page. Inspect the second beat with `agentic-screencast frames --source price.md --scene value --at @change --out total.png`.

```md
# Цена хлеба
lang: ru
sound: false

## value · motion.transformation
material:
  source: pages/pitch-discount.html

@cue {target: product, motion: still}
После семи снижаем цену вдвое.

@cue {moment: change, target: benefit, motion: highlight}
Четыре буханки по 60 рублей дадут те же 240.
```

- Choose `motion.reveal`, `motion.transformation`, `motion.assembly`, `motion.proof`, `motion.mechanism` or `motion.contrast`. Name the material, then write the speech below each `@cue`. For a wordless shot set `duration` in seconds. Use `~ ` below a phrase to change pronunciation.
- HTML exposes a subject with `data-cinematic-target="benefit"`. A beat inherits the previous target. Use `still`, `highlight`, `inspect` or HTML-only `kinetic` for an explicit motion. `effects: false` disables automatic staging and defaults the outgoing join to a cut. Explicit motion, page animation and sound have separate controls. An explicit `inspect` takes priority over automatic moves. See [camera timing and shared views](cinematic.md#write-one-scene).
- For WebM, MP4, MOV or MKV write `@cue {mark: "@saved", target: receipt}` above the phrase. The mark names a time in the take and the target names the visible region. The builder reads `booking.webm.marks.json` beside `booking.webm` and maps rectangles to the centred cover crop. Override entries with `material.marks` such as `{"saved":3.2}` and `material.targets` such as `{"receipt":{"area":[0.2,0.3,0.4,0.15]}}` in fitted frame fractions (left, top, width, height). Marks follow recording order. The builder fits the intervening footage to the words and holds the last marked frame. Repeating a mark creates a hold. Use an explicit `mark` to anchor time even when its name matches the target. Keep beat marks for moving clips without `freezeAt`.
- A scene `direction` overrides film `direction`, then the genre default. `product-demo` or no genre selects `product-cinema`, `pitch` and `release` select `pitch`, `explainer` selects `technical`, `reel` and `trailer` select `vertical-burst`. Other directions are `kinetic-poster`, `warm-terminal` and `editorial`. Put `seam` on the incoming scene. Choose `cut`, `reveal`, `scale`, `surge`, `dissolve` or `continuity`. The latter morphs a shared HTML target across a join or uses a push.
- Set `frame` with `width`, `height`, `fps` and optional `scale`. Set `zone` to `platform` or `plain`. Set a film or scene `look` by preset or object. Only a wide film takes `bars`. Captions default to `everywhere: true`, with scene overrides for `style`, `position`, `size`, `look` and `everywhere`. Only film captions take `srt`.
- Omit `voice` for the local stub or select an authorized engine. Set `lang` and optional `pronounce`. Film or scene `sound: false` turns off generated music and accents. Set `sound.music` to `pulse`, `drive`, `groove`, `room` or `false`, `sound.accent` to `impact`, `hit`, `key`, `page` or `false`. `level` is −50 to −6 dB, `duck` is 6 to 40 dB under speech.
- `animatic` previews about six seconds around the action and joins, using the adjacent scenes and existing takes. Default selection is the first `climax: true` scene or the one with most beats. It uses a local stub even for a voiced film, retaining enabled music and accents. Add `--narration silent` for zero audio streams. Only `animatic --narration spoken` uses the selected real voice and may incur charges.

Check the full timeline and its joins with `review`. `build --only value` keeps the timing allowance for adjacent transitions but only renders one scene. Verification requires a complete export.

```sh
agentic-screencast build --source story.md --narration silent --out bakery.mp4
agentic-screencast frames --source story.md --scene value --at b2 --timing-from bakery.mp4 --out total.png
```

Editable examples include [type](../example/motion/kinetic-typography.md), [mask](../example/motion/masked-reveal.md), [mechanism](../example/motion/mechanism-data.md), [continuity](../example/motion/transformation-continuity.md) and [portrait](../example/motion/vertical-reel.md). Keep their sibling `pages/` folder.

### Markdown scenes

A scene is a block: a heading with an identifier and a kind, several
"key: value" fields, then speech as ordinary paragraphs without quotes. It can
be prepared by an agent or a person, and the engine receives the text to voice.

A paragraph normally forms one beat. A line containing `@moment name` starts a measured part, including inside the paragraph. Names are unique within each scene. A `~` line replaces the speech of that part. Use `visualScript` from `agentic-screencast/compiler` to see the sequence of text, spoken form, focus and Report actions. A beat has its own
recording, its own length and its own cache key; the scene duration is the sum of the beats
plus a tail. Re-recording one beat does not touch its neighbours. A line starting with `~`
sets the spoken variant of its beat: the ordinary text stays on screen and in front of the
reader, while synthesis and recording addressing get the variant.

```markdown
# Evening bread
lang: en
voice: {"engine":"stub","cps":15}
captions: {"style":"subtitle","everywhere":true,"srt":true}

## e1 · slides.compare
title: Six loaves left at seven
left: Full price :: 2 × 4 = 8
right: Half price :: 4 × 2 = 8
at: b1 b1 b2

Two loaves at four coins each bring in eight coins.

@moment break-even
At half price we need to sell four to earn the same amount.

## e2 · slides.chapter
title: What if we sell five?
body: Ten coins in the till, one loaf left

Selling a fifth loaf brings in two extra coins. Only one loaf goes unsold.
```

**A scene's kind belongs to the material PROVIDER, not to the tool.**
In the scene heading the provider comes before the dot and its kind after it:
`## e1 · slides.compare`. A provider with a single kind is written without
a dot: `## s09 · page`.

Only `report` scenes need Agentic Report 1.0.0 or newer. Local HTML in a `page` scene works independently. For source contract 2 and precise timing of isolated models via `sample`, [install 1.1.0](directed-scenes.md#choose-the-report-compiler) in the film project or use its self-contained HTML in a `page` scene.

| Kind | What for | Required fields |
|---|---|---|
| `slides.chapter` | animated introduction or a chapter of meaning | `title`, `body` |
| `slides.compare` | "without / with" comparison in two columns | `left`, `right` |
| `slides.chain` | diagram with arrows and a return-arrow caption | `nodes` |
| `slides.number` | a large quantity with a caption | `values` or `value` |
| `slides.quote` | a verbatim quote of someone else's answer: a large quote mark, the source as a label, the words typing in | `parts` |
| `slides.hero` | opening statement: the title rises word by word, an image may serve as background or be poured into the letters (`fill`) | `title` |
| `slides.steps` | steps lighting up one by one following the speech | `items` |
| `slides.features` | a grid of two to six capabilities with icons | `items` |
| `slides.timeline` | milestones on a line that is drawn out to each one, a glowing head leading it | `items` |
| `slides.counter` | numbers counting up like a counter, shares as a ring, a small trend line under each (`spark`) | `values` or `value` |
| `slides.beforeafter` | two states of an interface in one frame: "before" on the left, "after" on the right, the divider moves | `image` and `after` |
| `slides.perspective` | a snapshot on a screen in perspective (WebGL): camera fly-around, glare, reflection | `image` |
| `slides.parallax` | a snapshot splits into panels at different depths, nearer ones drift more | `image` and `panels` |
| `slides.chart` | a chart from a "label,value" CSV: bars grow, the line is drawn, the peak is highlighted; `type: race` runs a bar chart race over the periods of a CSV | `data` |
| `slides.code` | code being typed with highlighting; from a scenario string or a file | `code` or `file` |
| `slides.photo` | an image with a slow push-in to a point and a caption | `image` |
| `slides.shot` | a screenshot in a browser or phone frame, floating in 3D | `image` |
| `slides.outro` | final card: title, line, call to action, address | `title` |
| `slides.card` | trailer card: one to three words filling the frame, flying in with a flash and shake | `title` |
| `slides.titlecard` | the film's name in widely spaced capitals with glare and bloom | `title` |
| `slides.marquee` | an endless strip of logos or labels, one row or two in opposite directions | `items` |
| `slides.stack` | a deck of cards: on each item the top one flies off and the deck moves up | `items` |
| `slides.orbit` | icons circling the title on one or two orbits | `items` |
| `slides.chat` | chat bubbles in turn; before each answer a sheen runs across "Thinking…" over skeleton bars | `items` |
| `slides.carousel` | cards in a real 3D ring that turns to each item | `items` |
| `slides.globe` | a WebGL globe of dots: arcs from the first city to the others, a ping and a label; `map: flat` lays them on a flat map | `items` |
| `slides.layers` | an exploded view: panels of a snapshot lift off to their depth while the camera tilts, then settle flat | `image` and `panels` |
| `slides.bento` | a bento grid: a large first cell, the last ones wide so the grid closes, the rest small, each tilting in from depth | `items` |
| `slides.wall` | a wall of screenshots tilted in 3D, its columns sliding past each other under the title | `images` |
| `slides.cloud` | labels or icons on a turning sphere, the near ones large and bright | `items` |
| `slides.shell` | a working terminal: commands type after the prompt, a spinner turns, output appears | `items` |
| `page` | a ready page: an interface snapshot or your own layout | `page` |
| `report` | a page agentic-report builds from its original Markdown for every scene, preserving its block targets and source; its top bar, review, scheme toggle and theme switcher are off unless the report's metadata names those keys; needs agentic-report >=1.0.0 in the project | `report` |
| `video` | a ready video file instead of a drawn page | `file` |

For `page`, `pageVertical` may name a separate HTML file laid out for a 9:16 frame.
It is selected when the film is vertical, including with `build --format vertical`;
otherwise `page` is used. Translate file choices with `page.en` and
`pageVertical.en` when the film has an English variant. Without `pageVertical`,
a landscape page begins with the complete source viewport in a vertical build,
then moves smoothly to the assigned detail; without a focus it remains whole. The selected
portrait page also appears in `frames` and the recording preview; a missing
selected file is an error, not a reason to use the landscape file.

The third column names only the required fields; the other allowed ones
are listed by `docs/atlas.md`. For the chain that is `back` — the caption of the
return arrow; for the quantity, `label` and `tags`; for a screen scene, `zoom`,
`spotFrom` and `focus`. What each slide field does — entrances, frame motion,
live background, device frame — is described by `references/slides.md`;
the film look, brand colours and the theme of part of a film — by `references/themes.md`.
How these theme tokens correspond to agentic-report's, so a film and a report page share one look,
is in [the theme-tokens map](theme-tokens.md).

`items` entries are written like the columns: `Title :: explanation | …`; an emoji
at the start of an entry becomes its icon. If `at` has not named the moments, the entries
come out each on its own beat when there are enough beats, and otherwise at an even step
over the whole speech of the scene. Images and code are embedded into the generated page,
so replacing a file under the same name rebuilds the scene.
For a dense `slides.steps`, six to eight items use two columns in landscape and
a vertical sequence in portrait. Four short `slides.chain` nodes share one
landscape row and stack in portrait. For longer copy, check authored bounds and
legibility observations. Record any unresolved legibility limits.

A video insert is fitted to the film's frame: it is scaled preserving
proportions, padded to the required size and converted to the film's
frame rate. Its speech is the same as any scene's, and the speech sets the length;
a scene **without speech** is legal for video, `slides.chapter` and `page`. For an ordinary
video the file sets the length; for a silent chapter and a saved page set
`duration` in seconds so that the text has time to appear and stay readable.
If shorter than the scene, the last frame is held; if longer, it is cut.
Annotations may extend a scene so the text can be read.

### Motion over real video

The common `overlay` field works for `video`, `page` and other scene kinds: camera,
highlight, cards, titles, marks and magnifier. The `speed` field of a video scene
slows down a stretch of the clip or stops time inside the same shot;
`freezeAt` holds one real frame of the clip. Their fields, defaults and
behaviour are described by `references/overlay.md` and `references/text.md`;
the [working example](../example/kinetic-video.md) shows an intro, a clip and a
freeze frame in one scenario, and the [self-contained example](../example/idea-video.md) shows
a saved page with a push-in by CSS selector and the caption "illustration".

A manual pointer `overlay.pointer` with `click:true` draws a ripple but does not press
the button in the source recording: record real actions with Playwright capture. On a
saved page or a slide the overlay can make the page answer instead: `overlay.actions`
switch a toggle, a tab or a menu and reorder a list with its elements gliding to their
places, the pointer's `drag` carries an element, `overlay.thinking` lays "AI is thinking"
over the answer's place and `overlay.torch` follows the pointer with a circle of light
(`references/overlay.md`).
A named `freezeAt: @saved+0.25` follows the frame a quarter second after the recorded event through cuts and speed changes. For a numeric `freezeAt`, `build` and `frames` select the frame after applying `from`, `to` and any
retiming from `speed` or `spotlight.slow`. The camera uses the same scene layout in both
commands. A speech anchor in `spotlight.slow` can move a stop and change which frame the
preview selects when estimated speech differs from the build. Use `frames --timing-from film.mp4`
to retrieve the exported frame. Inside a device, the camera and `spotlight` take clip fractions. Ordinary marks with numeric `area` and stickers with `point` take frame fractions. For `"area":"@box"` the compiler places the recorded element on the device screen using the take size in the marks file. Outside a device the compiler applies `fit`. Preparation fails when a named rectangle lacks viewport dimensions in the marks file or lies entirely outside the take or crop.

With both `size` (viewport) and `recordedSize` (encoded frame) in the marks file, Screencast accounts for the capture scale and padding on the right or bottom. The video must match the aspect ratio of `recordedSize`, even when the viewport has different proportions. When only `size` is present, the video must have the viewport’s aspect ratio. A mismatch blocks preparation of the named area. Keep the marks file with its original take.

Automatic zoom ignores clicks outside the picture. Change the crop or choose another target. Loupes sample the camera position at their start. Keep the shot steady while a lens is active. When its target is entirely outside at that instant the build omits the lens and reports the missing area. With capture marks, `autoZoom: true` also works with `speed`. The camera follows the retimed recording. Inspect the result near each slowed action or hold.
When the preview reports `sourceTimebase: "retimed-clip"`, its `source` is the second
in the prepared clip.

Named spotlight and overlay cues follow the event through `speed` and earlier `spotlight.slow` edits. When `until` names a recorded event, the spotlight’s own slowdown also shifts that end. Edits preserve the order of events in the take. End a stopped spotlight with a speech or playback time so the recording can resume. Numeric times stay in playback seconds. The export report keeps events within the scene, including the closing boundary of a moving clip. A preview at that boundary uses the last available frame. A held scene shows the selected mark at local zero and skips other take marks. For a visible take mark, the build report keeps `clip` in the trimmed recording, `local` in the retimed scene and `film` in the finished video, all in seconds. Use `frames --at @saved --timing-from film.mp4` to see the first frame at or after the event.

The scene field `stills: @saved :: check the result` requests a control frame
at a named take mark. A beat (`b2+0.3`), scene share (`80%`) or step
(`every 1s`) also works. A full build writes frames to `<film>.stills/`
and reports each `scene`, `moment`, `time` in finished-film seconds, `note`
and `file`; `--only` does not extract them.

Field values are written as a short marked-up list. There are two separators,
and they mean their own thing in each field — here are all of them:

| Field | How to write | Example |
|---|---|---|
| `left`, `right` | `Title :: item \| item` — the column title and its content; a single value without `\|` becomes a paragraph. The mark `(bad)`, `(good)`, `(plain)` in the title sets the colouring | `What arrives (bad) :: "done" \| does not work` |
| `nodes` | chain nodes separated by `\|`; the mark `(acc)` or `(bad)` colours a node | `set it myself \| did it myself \| declared it myself (bad)` |
| `values` | `quantity :: caption` pairs separated by `\|` | `300 :: nodes \| 24 :: actions` |
| `parts` | `caption :: text` pairs separated by `\|`; the quote text goes as is | `answer :: step accepted` |
| `tags` | a plain list separated by `\|` | `what it is \| why \| how to start` |
| `back` | one line: the caption of the return arrow | `nobody holds the frame` |
| `note` | one line below the content: compare, chain and quote; on number, counter and chart the source of the figures; other kinds refuse it | `a rendering of the answer, not a capture` |

`at` gives the moments elements appear, as **anchors**:

| Anchor | What it means |
|---|---|
| `b2` | the start of the second beat of speech |
| `b2.end` | the end of its speech: the start of the third beat, and for the last beat the end of the scene's speech, without the tail and transition |
| `b2+0.4`, `b2-0.2` | 0.4 s after the start of the beat, 0.2 s before it |
| `40%` | a share of the scene duration |
| `1.2s` | seconds from the start of the scene; a bare number is also seconds |

Without `at`, elements appear **each on its own beat**: the first on the first,
the second on the second. A scene has more elements than fields: the header (kicker
with title) is also an element, and it is always first. `compare` has three
(the header and two columns), `chain` has the header, each node and the return caption,
`number` has the header, each quantity and the label row, `quote` has the header
and each part. An anchor pointing beyond the last beat is rejected by parsing,
which names the scene's number of beats. This is exactly what anchors exist for: the slide
assembles itself following the speech and stretches with a recording of any length.
A moment written in seconds cannot do this — it is fixed before the recording
and knows nothing about it: the line came out longer, and the element waits half the scene;
shorter, and the scene ended before it appeared.

The same anchors are accepted by `focus` of a screen scene (`selector @ anchor`),
`spotFrom`, `spotlight` and `at` of any element of the `overlay`
(`{"at":"b2+0.5",…}`; there also a share of the scene, `40%`). **An unknown field is a parse error,
not silence:** a typo in a name would otherwise quietly throw away the slide's content.
A missing required field is also a parse error, and it names the scene
kind and the field name.

For a `page`, `target` frames a region and `mustRead` checks the text promised to the viewer. Use `zoom: 1` and `spotFrom: none` for an unobstructed view. The optional `focusRoot` scopes named beat targets independently of the camera.

The base duration follows measured beats plus a tail, rounded up to a frame. Annotations can extend the scene to the end of the last card or click.

### Language and reading rules are film data

```markdown
lang: ru
pronounce: "ru-latin"
```

`lang` is the film's language: the recording page is labelled in it, the
generated pages are marked with it, and this build's failures speak it. If not named, it is taken
from `AGENTIC_SCREENCAST_LANG`, then from `LANG`, otherwise English. The tool by itself
does not know or choose the film's language.

`pronounce` holds reading rules: **the text for voicing is not the same as the text
on screen**. One engine reads Latin script itself, another silently skips it;
an abbreviation must be pronounced letter by letter, and a website address must not be pronounced
at all. These are properties of the language and the subject area, so they come as
data — the name of a shipped set, a path to your own file, or directly as an
object:

| Set | What for |
|---|---|
| `ru-latin` | Russian speech, the engine does not read Latin script: a dictionary of abbreviations plus letter-by-letter replacement of the rest |
| `ru-abbr` | Russian speech, the engine reads Latin script itself: only abbreviations are fixed, addresses are dropped |

Your own set is an object of four optional parts: `say` (replacements
of whole words), `translit` (letter-by-letter replacement), `drop` (what to throw out),
`cleanup` (tidying up after replacements), plus `order` (the sequence of steps), `script` (the transliteration pattern)
and `caseSensitive`. Terms of your own domain are added here, not to the
tool.

The order of steps is not a detail: a dictionary applied before dropping
addresses manages to rewrite a piece inside a domain, and the address stops being
an address — instead of disappearing, it is pronounced half
rewritten.

Read adjacent passages together before synthesis. Import `parseSource`, `speechPlan` and `audienceParagraphs` from `agentic-screencast/compiler`. Use `audienceParagraphs(plan)` for one paragraph per voiced scene or `audienceParagraphs(plan, id)` for the selected passage and its nearest spoken neighbours. Timed subtitles, karaoke and SRT split text within a recording. The static `bar` shows the scene caption all at once and may receive the advisory `overloaded-line`. SRT uses the display text even with a spoken override.

Preview prepared speech with `const plan = speechPlan(parseSource("story.md"))` without invoking an engine. `pronunciationSchema()` from `agentic-screencast/compiler` describes the dictionary fields. Explicit beat speech bypasses rules; otherwise `voice.rules` replaces film `pronounce`. See [pronunciation](pronunciation.md) for examples, preserved identifiers and captions, measured anchors and karaoke limitations.

Changing the prepared words or the effective model or voice changes the recording key. Unused entries in the film's pronunciation dictionary leave it unchanged. `--keys-only` may synthesize missing audio and incur charges.

### Frame, quality and styling are film data

```markdown
# Film title
frame: {"width":1080,"height":1920,"fps":30,"scale":1}
encode: {"crf":18,"preset":"veryfast","pix":"yuv420p","audio":"192k"}
theme: calm-paper
```

| Header | What it sets | Default |
|---|---|---|
| `frame` | frame width and height, frames per second, `scale` | 1920×1080, 25, 1 |
| `encode` | video quality and audio bitrate | crf 18, veryfast, yuv420p, 192k |
| `theme` | the name of a shipped theme or styling variables: they go to the page root and to the overlay | `neutral` |
| `scheme` | `light` or `dark`: the scheme of every named theme in the film; its role colours come from the palette file shared with agentic-report | each theme's own |
| `format` | format preset: `landscape`, `vertical` (1080×1920, 30 frames, with the platforms' safe zone), `square` | — |
| `zone` | `platform` keeps feed controls clear, `plain` gives balanced side margins outside a feed | `platform` |
| `look` | film look: grade, vignette, grain, letterbox — by name or as JSON | — |

The list of themes with their fonts, the theme contract variables and the rules of partial
overrides (`theme: {"preset":"noir","--acc":"#7aa2ff"}`) are printed by `agentic-screencast
references/themes.md`. An unknown theme name and an object without `preset` that lacks a
variable are parse errors that name what is available and what is missing. Every theme but
`blockbuster` has a light and a dark scheme; a scene names its own with
`theme: {"preset":"noir","scheme":"dark"}`, and an unknown scheme or one a theme lacks is a
parse error that lists the schemes it has.

**Vertical and square in one line.** The header `format: vertical` sets a
1080×1920 frame, 30 frames per second and the platforms' safe zone; `format: square` sets
1080×1080 and the same 30 frames; `frame` still overrides size and frame rate, and
the zone is recomputed for the frame.
A horizontal scenario is built vertically with the `--format vertical` flag
without rewriting. How the frame is laid out and what the build measures is in
`references/vertical.md`; how to make such a film readable on a
phone is in the [guide to vertical films](vertical-video.md).

The rest is described in the tool's help, in one place per topic:
scenario skeletons by genre (`new`), frames without building (`frames`), reference
frames `stills`, the directing rules `build --check`, long fields over several lines and
translation from the same scenario (`.ru` fields, the `[ru]` speech block, `--lang ru`) —
`references/vertical.md`; hand-drawn marks, glints, bursts and the magnifier —
`references/text.md` and `references/overlay.md`; transitions and the `fade` field — `references/transitions.md`;
a film for a web page — `references/web.md`.

A vertical film, thirty frames per second, a light theme — all of this is the
scenario header, not an edit to the tool. The shipped slides are drawn
on a grid 1280 wide and stretched to ANY frame: font sizes and spacing
stay the same numbers, only the magnification changes.

The `scale` multiplier increases browser capture density. A 1280×720 viewport at 1.5 yields 1920×1080 source pixels. Check the encoded dimensions in `audit.measured.video`. Theme variables are applied to `:root`.

Changing the frame or the quality invalidates the frame cache — by design:
what was built at the old size does not fit the new one.

Keep generated pages (`slides/`), sound assets (`.agentic-screencast/cinematic-sound/`) and generated plans outside version control. The builder writes a `.generated-pitch-<digest>.json` file beside the source for each distinct plan, so a separate preview can run without changing an active build's selection.

## The material provider contract

What a scene is drawn with is decided by the **provider**, not the tool. The core
does not know a single scene kind: it asks whoever the heading named
what kinds it has and what fields they have, and asks it to generate a
page. So a film can be built from anything — your own layout,
a diagram, someone else's framework, a ready video — without touching the tool.

A provider is an **ordinary program**; the implementation is written in any language,
without reading the source. It is declared in the film header:

```markdown
providers: {"my": "python3 /path/provider.py"}
```

### What a provider must support

Two subcommands. The answer is **JSON to standard output and nothing else**;
a refusal is a non-zero exit code and the reason in words on the error stream.

| Subcommand | Arguments | Answer |
|---|---|---|
| `kinds` | — | `{kind: {about, fields, required, effects?, check?, fileField?, video?, offline?, shown?, staging?}}` |
| `page` | `--scene-json`, `--out` | `{file}` — path to the generated page |

- **`fields`** — which fields a scene of this kind may have; **`required`** —
  "at least one of" groups. By them the core rejects a typo in a field name:
  without this the scene's content would quietly drop out.
- **`effects`** — schedule defaults for the kind: push-in, spot, transition.
  The choice stays with the provider, the core executes it; a scene may override with its own fields.
- **`check`** — frame acceptance thresholds: by them the check judges exactly this
  material. A slide is sparse and its text is read, a screen is dense and what it
  needs is recognition — their numbers differ and are not hard-coded in the tool.
- **`shown`** and **`staging`** — which fields the viewer reads in the frame and which
  control the showing. By `shown` the translation rule (`build story.md --check --lang ru`) names
  a field left untranslated; a kind that has not split its fields is not
  checked by this rule.
- **`fileField`** — the material is taken as a ready file named by this field,
  and there is nothing to generate. This is how `page` and `video` work.
- The page must be a **pure function of time**: the moments elements appear
  are written in `data-at` as anchors, and the compositing layer resolves them.
  The layer reads `data-at`, `data-type` and `data-kinetic` only on a page
  marked `<html data-sc-page>`; another tool's page keeps its own meaning of
  those names.
- The page declares **the number of its schedule elements** with the
  `data-slidecast-elements` attribute on the body. By it the order check tells
  "the page did not render completely" from "this is intended"; a page
  that is silent is checked only for being non-empty.
- The page declares **what counts as its content** with the
  `data-slidecast-content` attribute — a comma-separated list of selectors. The frame
  criterion requires at least one of the declared items to be in the frame;
  a page that is silent is not judged by this criterion at all. The check
  knows nobody's markup — otherwise a frame of someone else's material would be declared
  empty, however meaningful it is.

Conformance is checked by a program, not taken on trust:


## Checks

For authored HTML synchronized to named speech, see [JavaScript on the scene clock](directed-scenes.md#javascript-on-the-scene-clock). The same guide links standalone and editable examples.

On `<html data-sc-page>`, use `window.renderAt(t, timeline)` for a seekable drawing. The optional [page helpers](directed-scenes.md#javascript-on-the-scene-clock) compute progress and a shared crop. TypeScript authors can import `AuthoredPageTimeline` from `agentic-screencast/page`.

### Prepared scenes

For integrations, use `generateFrom` and `preparedScenes` from `agentic-screencast/compiler` to prepare files and obtain a manifest without synthesis.

Read the JSON object with `contract: "prepared-scenes/1"`. Paths are relative to the scenario directory. Digests are SHA-256. A caller with a workspace boundary must check paths and symlinks before opening them.

- `format` distinguishes `markdown` and `cinematic`. `source` identifies the scenario. `inputs` holds the known dependencies. These include sticker images and custom emoji lookups. Preserve `optional: true, digest: null` as a requirement that the path remain absent. Invalidate reuse when an input changes or appears.
- In order, `scenes` contain `id`, `provider`, `kind`, `material` with `path`, `digest`, `recorded` and `generated`, prepared `artifacts` and compiler `dependencies`. Use the material for that specific scene. `take` describes mark metadata and original recording seconds. `beats` identify moments and authored focus. In Cinematic a beat can inherit its target. Its `mark` and resolved `clipAt` locate time independently of that target. `freezeMark` and `freezeAt` identify a held source instant even without beats. `freezeTimeBase` is `take-seconds`, `trimmed-clip` or `retimed-clip`. For Markdown, `take.authored` retains the original expressions. `take.trim` uses source seconds. `speed` and `slow` describe the edits. With `spotlight.slow`, a named stop stays in source or trimmed seconds until the speech timing determines playback speed. `targets` distinguishes search root, camera, `focus`, `mustRead` and named declarations. `targets.bindings` gives each overlay or spotlight anchor its role, available original name, selector or resolved area, and coordinate space. In a device shot, camera and spotlight areas are clip-relative. Ordinary marks and sticker coordinates are frame-relative. Look for separate `magnet`, `drag` and `glide` selectors. Prepared times are provisional.
- `evidence.expressions` is `unsupported` on recordings and Cinematic. For a required expression use a Markdown scene with a suitable HTML or Report target, then run `checkFrames`. `check-required` leaves the binding unproved. Camera position alone proves no emphasis. Timing is unmeasured and `captureInputs` is deferred. Check final scene inputs, measured times and focus observations in the build report before reusing evidence.

For a mounted page use `observeSubject` from `agentic-screencast/capture`. Seek the page first, then pass the same scene time in seconds. A mismatch on the mounted clock returns `stale`. Use `{composition:"map", target:"gate", t:3}` for a direct DOM measurement or `{island:"map", target:"gate", t:3}` for a model declaration. Optional `crop` and `output` rectangles use `x,y,width,height`. The output defaults to crop pixels starting at zero. For an island outside the stage you can supply `moments` with names and scene intervals. Capture waits for visible models intersecting the camera window. When a hidden model comes into view, it receives the current time. The status distinguishes `measured-dom`, `reported-geometry` and unavailable observations. An unsupported model remains a whole region. A box alone cannot prove text readability.

### Code-tour frames and narration

The current build report identifies the scenario and exported bytes. Each beat includes display text, prepared speech, audio key, measured start and duration. For declared focus, the report names the target and expression, sampled film frames and any failed condition. The renderer observes hold geometry on every rendered frame. Uninstrumented beats carry `not-requested`.

Delivery compares the first beat with the scene's speech lead, then checks the sequence of measured beat ends in that scene. It also checks the relationship between local time and the film's timeline, and whether focus observations fall inside the reported beat.

In Markdown put one `@focus owner :: hit?.target` or `@hold owner` on its own line in the narration paragraph. The expression after `::` is optional and must match exactly once within the named object. Report gives objects and slots addresses such as `owner:value`. In custom HTML set `data-scene-target="owner"`. The active element receives `data-sc-beat-focus`. By default names resolve within the camera target or document. To choose another scope, set `focusRoot: article` to a selector matching one element.

```markdown
@moment total
@hold price
@with quantity receipt for 1.5s
Four loaves at half price bring in the same eight coins.
```

`@hold` requires a stationary target. A single `@with` after it in the same paragraph requires the other named objects to stay visible for the entire beat. Use distinct names. Optional `for 1.5s` sets a minimum measured beat duration. It does not extend the voice recording.

Parse the JSON in `checkFrames(story).output` from `agentic-screencast/diagnostics` for bindings in `focus`. A `resolved` binding matched the inspected state. A `failed` binding names the scope, target or expression to fix. A `deferred` one depends on runtime state. Read `sceneIssues` for camera or composition errors. Definitive errors stop a normal `build --details` before speech with `phase: "preflight"`. The build compares focus samples against the decoded export and tracks hold geometry. `review pitch.mp4 --source story.md` verifies the report, inputs and exported bytes. Inspect the result with `frames --timing-from pitch.mp4`.

For a voice-over, pass `--narration spoken` to build. The report compares samples from each beat with the encoded mix by time, level and correlation. A stub, inaudible sample or unrelated soundtrack fails the check. Use the timeline for quiet intervals. Pronunciation remains unknown. Use `--narration silent` for an export without audio.

Use `slides.code` with `file` and `lines`, or embed the HTML from `codeFragment(source, "3-10")` in a named target. Add `--code-style` to build for measured syntax colouring. Browser observations check visible token colours and contrast at sampled beats independently of focus. Monochrome code, contrast below 4.5:1 or an unmeasurable backing fails. Use an opaque solid backing over gradients or images. Keep the listing and its ancestors free of CSS filters and keep the root and body fully opaque. Use `await checkCodePage("page.html")` from `agentic-screencast/diagnostics` to scroll standalone code blocks into view and inspect each measurement.

For a soft image, compare `viewport`, `dpr`, PNG `capture`, then `audit.measured.video.width/height`. For raster images compare the selected file's physical `sourceWidth/sourceHeight` with its displayed bounds and density, accounting for `object-fit` and clipping. A vector or an unmeasured resource has null physical dimensions. For a 1920×1080 browser capture at a 1280×720 CSS layout, the technical examples use `frame: {"width":1280,"height":720,"fps":24,"scale":1.5}`. Increase the original raster density or redraw the code from text when the source has too few pixels. The cache rechecks the local resources that Chromium actually loaded, including SVG documents inside an object, before reusing the matching segment and observations.

### Source checks

For [shared scene time](directed-scenes.md#shared-scene-time) use `timeline.direct` to coordinate focus, movement and transfers. [Linked listings](directed-scenes.md#linked-listings) select an exact expression in each panel. On trusted sources `build story.md --preflight` generates working files, runs providers and loads pages without recording voice or exporting video. Its `directions` use estimated speech. Check the `pronunciation` hints against the full `speechPlan`. Run this separately from `--check`, `--allow-paid`, `--retry` and `--keys-only`.

A timing conflict in `--preflight` can depend on estimated speech. For example, a move from `b1` to `b2` needing 0.8 seconds may fail a 0.6-second estimate and fit a two-second recording. Check fixed conflicts and missing targets before spending money. When you already have the audio, use an ordinary build to check the actual interval. It uses available local recordings and checks known constraints before synthesis. A forecast cannot guarantee that every combination of tracks will fit. A conflict can still surface after paid speech has been recorded. Confirm the [voice permissions](workflows.md#voice-and-permissions) first.

Ordinary builds check these phases before synthesis and recalculate them at measured times. In the report compare `measuredDirections` with `frameObservations[].direction` for each scene. The technical timeline marks phase changes with `phase` and gives the source clock in seconds. These browser observations cannot establish that the viewer can read the exported image.

Use `build --check` for a read-only estimate. A full build also checks page bindings and samples the visible frame against provider limits. A required `mustRead` target must exist, fit the frame and meet the provider's text size. For slides, watch for placeholders, clipping, missing graphics and low contrast. The shipped defaults include 220 visible characters, a minimum 28 px body and contrast ratios of 4.5 for body and 3 for large text. Samples of animated content are partial. Inspect the reported scene before changing a deliberate hold or pause.

Use `agentic-screencast/compiler` for sceneSchema, motionSchema, pronunciationSchema, parseSource, speechPlan, visualScript, preparedScenes, codeFragment and verifyDelivery. Use `agentic-screencast/diagnostics` for checkFrames(story), checkOrder(story), checkProvider(command), checkVoice(command, authorized). These checks run in separate processes and return ok, output and diagnostics. Only use trusted programs. Voice tests synthesize a phrase and require explicit authorization.

## The voice-engine contract

The film's `voice.engine` selects a built-in engine or an external program written in any language.
For an external engine, give a path or a command in `PATH`, optionally with an interpreter.
A complete `--voice-json` object replaces the film's voice for one command.
These examples list names and check settings without synthesis.

```bash
npx agentic-screencast voices --all
npx agentic-screencast voices --engine openai
npx agentic-screencast voices --engine speechkit
npx agentic-screencast build --check story.md --voice-json '{"engine":"openai","name":"marin"}'
npx agentic-screencast build --check story.md --voice-json '{"engine":"speechkit","name":"kuznetsov","speed":1.2}'
npx agentic-screencast build --check story.md --voice-json '{"engine":"/path/python /path/voice.py","name":"baya","rules":"ru-latin"}'
```

### What an engine must support

Four subcommands. The answer is **JSON to standard output and nothing
else**; a refusal is a non-zero exit code and the reason in words on the error stream.

| Subcommand | Arguments | Answer |
|---|---|---|
| `voices` | — | list of voice names, `[]` if the engine does not enumerate them |
| `synth` | `--voice-json`, `--text`, `--out` | `{file, duration, engine, voice}` |
| `probe` | `--voice-json`, `--text` | `{fingerprint}` |
| `paths` | — | resources the engine resolves itself |

Requirements that must not be violated:

- **The sound is WAV 48 kHz mono.** The tool derives the scene duration from its
  length; a compressed format or another sample rate gives a wrong number, and the picture
  drifts apart from the sound.
- **Keep credentials outside voice data.** External engines can read their keys from the
  environment. Voice settings travel in command arguments and contribute to the cache key.
- **The fingerprint** (`probe`) identifies an external source of sound such as a human recording.
  Replacing a recording must change its fingerprint so the build picks up the new take.
  A synthesizer returns an empty string to reuse a take for the same prepared text and
  voice settings. A fresh synthesis can still sound different.

The fingerprint is mixed into the cache key **only when it is non-empty**. So
an empty fingerprint preserves the key of already synthesised lines.

Before testing a trusted external engine, obtain permission to run it, transmit the text and incur any charges. Then use `checkVoice(command, true)` from `agentic-screencast/diagnostics`. This runs real synthesis.

### Shipped engines

`agentic-screencast voices --all` lists built-in engines offline without keys. Each entry gives
`engine`, voice names (`voices`), `execution` (`local` or `network`) and whether the key form is
available on this system (`setup`). The catalog does not check credentials. Plain `voices`
lists SpeechKit names. With an external command, `voices --engine` runs that program.
The SpeechKit engine lists `kuznetsov`, a voice accepted by the API even though it is
absent from the [published voice table](https://aistudio.yandex.ru/en/docs/speechkit/tts/voices).

Use `stub` for drafts and automated checks, `recorded` for a human reading or `piper` with
a local installation and model. The macOS `say` list depends on installed voices.
Use a system voice only with the owner's explicit permission. See `references/voice.md`
and [voice and permissions](workflows.md#voice-and-permissions).

For OpenAI or SpeechKit, check the words with `audienceParagraphs(speechPlan(parseSource("story.md"), voice))` using the same voice settings as the build. Get the owner's permission to send those words to the
chosen provider and incur charges. Even `build --keys-only` can incur charges for missing takes.
Once the [provider key](#provider-keys) is available, use the authorized voice with `build`.
For example, run `agentic-screencast build --allow-paid --source story.md --narration spoken --voice-json '{"engine":"openai","name":"marin"}'`
for OpenAI or the following command for SpeechKit.

```bash
npx agentic-screencast build --allow-paid --voice-json '{"engine":"speechkit","name":"kuznetsov","speed":1.2}'
```

### Provider keys

- **OpenAI.** In the intended API organization, [create a secret project key](https://platform.openai.com/api-keys)
  with access to the selected Realtime or GPT-Live model. [API credits from an eligible ChatGPT subscription](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)
  can cover Realtime. Check activation, balance and expiration under Billing → Credit grants
  in the linked API organization. Further usage may draw on purchased credits.
- **Yandex SpeechKit.** Give a service account in your Yandex Cloud folder the
  [`ai.speechkit-tts.user` role](https://aistudio.yandex.ru/en/docs/ai-studio/security/).
  [Create its API key](https://yandex.cloud/en/docs/iam/operations/authentication/manage-api-keys).
  The engine needs no separate folder ID.

On macOS or Linux, run `agentic-screencast voices --setup openai` or
`agentic-screencast voices --setup speechkit` on the owner's computer. The owner opens the
printed one-time URL there and enters the key privately. The server listens on
`127.0.0.1:3727` by default. Append `--port 0` to choose a free port. It stops on save,
cancel or 15 minutes after launch. Saving makes no API call and grants no permission to spend.
On Windows, set the provider's environment variable.

Only a missing take needs a key. OpenAI looks for `OPENAI_API_KEY` and SpeechKit for
`CLOUD_KEY` in the process environment, then in `.env` files up from the working directory and
then up from the installation. Finally it checks its own personal file on macOS and Linux.
An explicit SpeechKit `key_env` restricts lookup to that variable in the environment or
`.env`, even for `"key_env":"CLOUD_KEY"`. An absent variable causes an error. Start the name
with an ASCII letter or underscore, then use ASCII letters, digits, underscores, dots or
hyphens. `OPENAI_API_KEY` is reserved for OpenAI regardless of case.

On macOS and Linux the files `~/.config/agentic-screencast/openai.key` and
`~/.config/agentic-screencast/speechkit.key` are shared across projects, independent of
`AGENTIC_SCREENCAST_HOME`. They contain plain text (file mode `0600`, directory `0700`,
no symlinks). Programs running as the owner can read them. The engine does not export
saved values to child processes. To replace a saved key, rerun setup and confirm replacement.
Check higher-priority sources if the account stays the same. Keep secrets out of chat,
command arguments, scenarios, logs, Git and deployments.

### OpenAI GPT-Live and Realtime

Set `voice: {"engine":"openai","name":"marin"}` in Markdown or use the same object
as `--voice-json`. Without `model`, the OpenAI engine uses [`gpt-live-1.2`](https://developers.openai.com/api/docs/models/gpt-live-1.2).
Use `voices --engine openai` to list the built-in voices for this model. To keep Live 1.1,
set `"model":"gpt-live-1.1"`. Both Live versions accept speaking `instructions` and
limit each beat to 3200 characters of prepared speech. All supported OpenAI models accept
`pitch` and `rules`. Check the model and voice together with `build story.md --check`.

To continue a film recorded with the former default [`gpt-realtime-2.1-mini`](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini),
add `"model":"gpt-realtime-2.1-mini"` to its voice settings even if the original script omitted it.
This keeps edited beats on Realtime and lets the build reuse matching recordings and retry tokens.
Keep the original cache and the exact order of entries inside inline `voice.rules` until the first
successful reuse. Reordering an embedded dictionary can hide an early recording and lead to another charge.

Omitting `model` and setting `"model":"gpt-live-1.2"` share cached audio and pending receipts for
the same text and voice settings. If you omit `model` and a new Live request would be needed,
a matching Realtime recording, receipt or metadata file stops the build before synthesis.
Select Realtime to resume, or explicitly select `gpt-live-1.2` after authorizing a separate recording.
If the cache for the selected model contains only the original take's metadata, a pitch-shifted
copy or that copy's metadata, the build stops before requesting another recording. In this case or if the build cannot
verify a previous take, restore the original WAV and its metadata before resuming.

The engine sends each uncached beat separately. Spell out numbers in the spoken variant
(`~` or `speech`) while keeping digits on screen. The engine compares the returned transcript
with the prepared words, ignoring case, spacing, ordinary punctuation and Russian ё/е differences. It can match a standalone integer from 0 to 9999 with its Russian words. Spell out signs, fractions and units.
Missing or changed words, a missing transcript or an incomplete stream stop the build
without caching that take or retrying automatically. A rejected take may still cost money.
Check the wording, access and quota before retrying. Matching words cannot confirm pronunciation or pauses. [Tell listeners clearly that the voice is AI-generated](https://developers.openai.com/api/docs/guides/text-to-speech).

For the owner's [local profile](../skills/agentic-screencast/references/voice.md#personal-openai-profile) use `{"engine":"openai","name":"Анна"}`. It applies automatically only to new films without a more explicit choice. Keep project IDs and profile instructions private. For custom OpenAI starter voices, keep the generated `local` reference with its matching settings. Both profiles use the Live model specified in the private file or `gpt-live-1.2` if omitted. A changed private profile can require new synthesis.

Set `AGENTIC_SCREENCAST_VOICE_JOBS=2` in the process environment for up to two simultaneous OpenAI recordings. With an explicit limit, `build story.md --check` shows `voiceJobs`. This includes GPT-Live and private voices. SpeechKit and other engines keep their own pacing. An error stops the queue from starting more recordings. Requests already sent can still incur charges.

Use the same working directory and cache for `build` and spoken `animatic`. Each missing take with an uncertain charge has its own token. Verify charges and permission for that take before passing `--retry token` with a space. The retry can send only the matching request. If the command reports `Retry saved`, the corrected take is cached but the build is incomplete. Resolve any other receipts individually, then resume without `--retry` once the remaining new charges are authorized. See [voice recovery](../skills/agentic-screencast/references/voice.md#parallel-openai-recordings).

When the provider reports usage, the cached take's `.wav.json` stores `usage.seconds` for Live
or token counts under `usage` for Realtime (`inputText`, `cachedText`, `outputText` and `outputAudio`). Count each original
synthesis once when estimating cost. A local `pitch` change reuses the original recording
and copies its metadata. Check actual charges in the provider account.

### A film voiced with your own voice

The `recorded` engine implements the same contract as synthesis, so
the film is built with the same commands and the same cache:

```bash
npx agentic-screencast build --source story.md --voice-json '{"engine":"recorded","dir":"/path/to/recordings"}'
```

The file name is the MD5 digest of the prepared spoken text plus `.wav`. Two beats with the same spoken text share a recording. Check `speechPlan` before recording. An explicit spoken variant takes priority over film `pronounce`.

If the required file is missing, the build fails and says which line
is missing, where to put it and under what name. There is no need to guess the addressing
rule. If the file is in place but unreadable or damaged, that is also a failure
with the file name and the reason in one line, not a crash in the middle of rendering.

The directory is set by the `dir` field in the voice data; without it
`$AGENTIC_SCREENCAST_HOME/recordings` is used. The recording format is brought to the one the
contract requires (WAV 48 kHz mono) by the engine itself, so you can put in whatever
the voice recorder produced.

The recorded engine rejects `voice.rules`. Keep the film's pronunciation settings consistent between recording and building so the same text selects the same file.

**A re-recording reaches the finished file.** This engine's fingerprint is
a hash of the recording's content, so replacing the file changes the cache key, and the build
takes the new sound with the new scene duration. A fingerprint computed
from the file name or from the text would look like it works and would not give this:
the build would return the old recording while looking successful.

What voiced each scene is visible in the keys report — the `voiced` field:

```bash
npx agentic-screencast build --source story.md --keys-only
```

### Recording the voice-over with your voice

You do not have to put files into the directory by hand: the tool brings up
a page that shows the scene and its line.

```bash
npx agentic-screencast record --source story.md
```

The command prints an address of the form `http://127.0.0.1:<port>/` — open it
in the browser. For each scene it shows the picture the viewer will see
and its speech **by beats**: each has its own line to read aloud, its own length
guide and its own buttons. What was recorded can be replayed, re-recorded or deleted,
and re-recording one beat does not touch its neighbours. You can choose the input right there —
the list of microphones is next to the permission button; the browser shows device names
only after permission is granted, which is why it is asked for in advance.

The page opens even when a video take, its marks file or another scene's
material has not been created. Ready scenes can be recorded; a separate list
names the skipped scenes, missing files and required action. A normal build
still requires all material.

While recording is in progress you cannot switch to another scene — the scene labels
and navigation buttons are locked: the line being recorded is bound to the scene
selected when the button was pressed, and switching in the middle of reading would mean sound
in the wrong scene, on top of what was already recorded there.

**Build and watch.** The button above the list of beats builds the shown
scene and plays it right there, in a player: with the same core, the same
voice-over and the same schedule as the finished film — but a single scene,
so it takes seconds, not minutes. There is never paid synthesis: the sound
is taken from the recordings. The same build is `build --only` (the "Running" section).

When you are done, stop the interface with Ctrl+C: the server closes, temporary
images are removed, and the recordings remain in storage and survive
both the stop and closing the tab. After that the film is built with the usual
build command.

**Why a server and not a file on disk.** The browser grants the microphone only
in a secure context: `http://127.0.0.1` is one, `file://` is
not, and there `navigator.mediaDevices` is simply absent. The server listens
only on the loopback — the interface is not exposed to the outside.

**The length guide is an estimate, not a duration.** Only the sound gives the real
length: after recording, the guide is replaced by the measured duration,
and exactly that is what the build takes as the scene length.

The recordings directory is the same one the `recorded` engine reads from, and the file
address is computed by the same code. The browser produces a compressed stream, but
storage receives the contract's WAV 48 kHz mono: a person who looks into the directory will find
sound there, not a browser container.

Local free Silero synthesis ships as an **external implementation**
(`external/silero/`): it depends on torch, and that is an environment of about
600 MB, which only those who need it should pay for.

The rules for reading text for synthesis are declared in `src/speech.ts`: Silero
silently skips Latin script, so for it Latin is rewritten
in Cyrillic, while SpeechKit reads it itself. On screen the original spelling
remains in both cases.

Rules are selected explicitly by film `pronounce` or by `voice.rules`. An engine name does not automatically select rules; `voice.rules` replaces film rules, while an explicit beat variant bypasses both. For an external engine, name an available rules file directly:

```json
{"engine": "/path/python /path/voice.py", "name": "baya", "rules": "ru-latin"}
```

Changing the engine, voice or tempo invalidates both the sound and the frame cache —
by design: the scene duration is derived from the length of the line.

The draft `stub` voice's `cps` is only an estimate. For a closer draft, obtain permission for the chosen voice and cost. Add `--allow-paid` for an authorized network voice. Then
voice one scene with the approved settings using `build --only <scene> --keys-only
--voice-json '<voice>'`, divide its spoken-character count by its beats'
`spoken` seconds in the report, and use the result as `cps`. The sound is
cached for the final build. `--keys-only` never runs a camera retake. While a retake is pending, `duration`, `key` and `cached` are null and `estimatedDuration` is provisional. Music-dependent shots can have a known duration while their segment key is still unknown.

### SpeechKit request pacing and recovery

SpeechKit requests run sequentially within a process, including response-body consumption. `SPEECHKIT_REQUEST_INTERVAL_MS` sets a minimum completion-to-start pause; it can help when a service accepts spaced requests but fails on consecutive ones. Choose the interval from observation or the account's actual limits. A gateway timeout alone does not establish a quota problem.

`SPEECHKIT_MAX_ATTEMPTS` limits attempts on HTTP 429 only. A connection loss, incomplete body or gateway error never triggers an automatic resend.

Both settings come from the environment or `.env`, outside voice data. Changing them preserves the sound cache key. Resume the same build with unchanged narration, voice and cache after resolving a service failure; completed beats need no new synthesis. Separate CLI processes have separate queues, so concurrent builds do not enforce a shared account rate.

## An interface snapshot as a page

```bash
npx agentic-screencast snapshot <settings-file.json> [pages-directory]
```

A page of a running application is saved via the Chromium debugging protocol
as MHTML and then used as an ordinary scene page. This is done
because the interface is rendered on the client: a page saved the usual way
would, when opened from a file, run its script again, the requests would go
nowhere, and the frame would show an empty screen.

Use MHTML for a static snapshot. For a custom page you can instead supply self-contained HTML and let `window.renderAt(t, timeline)` draw each state from the scene clock. Keep all required assets local. The compositing layer loads before the document.

**The subcommand knows nothing about your application.** How to sign in, which cookies
to set, what to wait for, what to click and move — all comes from the settings:

```json
{
  "base": "http://localhost:8080",
  "width": 1920,
  "height": 1080,
  "signIn": {
    "url": "/api/auth/sign-in/email",
    "json": { "email": "${APP_USER}", "password": "${APP_PASS}" },
    "cookies": ["session_token"]
  },
  "cookies": [{ "name": "beta-accepted", "value": "true" }],
  "screens": [
    { "id": "board", "path": "/board", "await": "[data-testid=card]",
      "prep": [{ "zoom": 1.45, "pause": 600 }], "settle": 1500 }
  ]
}
```

| Field | What it sets |
|---|---|
| `signIn` | the whole sign-in request: `url` (absolute or relative to `base`), `method`, `headers`, `json`. Response cookies are carried over to the browser; `cookies` names the needed ones individually, without it all are taken |
| `cookies` | cookies the application expects besides the session: consents, modes, language |
| `screens[].id` | the page file name; it must be unique — settings with two identical ones are rejected, otherwise the second snapshot would overwrite the first |
| `screens[].await` | **a data selector**: waiting by time can catch a loading indicator, and the "frame is not empty" check would come out green on a spinner |
| `prep` | what to do in the live application before the snapshot: `click` (how many times — `times`), `zoom`, `drag`, `inject` (`css`, `js`), `wait` (pause in milliseconds) |
| `prep[].pause` | how long to wait after the action: after `click` 120 ms by default, after `zoom` 400; `inject` has its own pause, `inject.pause`, 300 by default |
| `screens[].settle` | pause before the snapshot itself, in milliseconds: time to finish drawing what cannot be expressed by the wait selector — such as a graph layout or an animation that finishes playing after the data appears |
| `drag` | bring the element `to` into the middle of the frame by dragging the `surface`; `avoid` lists what must not be grabbed — elements that are dragged themselves |

Public pages do not require sign-in — then `signIn` is simply not declared,
and the snapshot is taken as a guest, that is, exactly as an outsider
will see the page.

A string of the form `${NAME}` anywhere in the settings is substituted from the environment
or from the project's `.env`. Keep credentials out of the settings file. Inspect saved markup and resources for private data before sharing a snapshot.

Magnification is done in the live interface (`prep`), not by stretching the
snapshot: the interface's service labels are 10–12 pixels, and in a
1920×1080 frame they could not be read otherwise.

A `page` can show the whole document without a target. The check requires page content and at least 85% coverage. An optional `mustRead` selector must resolve, fit completely and reach 16 screen pixels after scaling.

For a specific target other than `body`, the unscaled area must reach 0.2% of the frame. The scaled area may reach 115%. During a zoom the unscaled area normally needs to be below half the frame. A fully visible fitted composition can use a larger area. Check the actual edges and any small text at viewing size.

## What the tool does not do

The author chooses the story, verifies facts and decides what the viewer should understand. Use the local timeline to evaluate how the cut serves that goal. A technical pass cannot establish whether the explanation works.
