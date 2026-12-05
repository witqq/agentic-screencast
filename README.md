# Agentic Screencast

**English** | [Русский](README.ru.md)

Agentic Screencast is a video-building CLI for AI agents. An agent turns a product, prototype, idea, or research finding into a scenario, builds a video presentation, checks the result and hands the viewer an MP4. Use it for walkthroughs, visual explanations and narrated presentations.

The agent owns research, writing and review. The CLI turns declared scenes into web pages, generates speech or uses recordings, derives timing from audio, renders frames in Chromium and joins them into an MP4. Structured schemas and JSON build reports let the agent inspect inputs and results without operating a video editor.

The Playwright capture API records real browser actions with a cursor and click ripple driven by the same input events as the application. The CLI then assembles those clips or renders saved pages from a declarative scenario. Unchanged scenes can be cached and rebuilt independently.

## Give the task to an agent

Start with the [Agentic Screencast skill](skills/agentic-screencast/SKILL.md), the [agent entry point](AGENTS.md), and a [small scenario](example/agent-video.md). A request naming a product or feature is enough to begin: the agent can inspect available sources and choose a storyline, then ask only for genuinely missing access or a consequential decision. It should build a free silent draft before requesting paid narration.

Work through the skill: it carries the path from a request to a checked film, the brief the agent must collect and the knowledge base it reads. Claude Code and Codex install skills themselves, so ask your agent for it, for example: *"Install the Agentic Screencast skill from skills/agentic-screencast in this repository and use it to make a one-minute film about our export feature."*

## Install

You need Node.js 20 or newer. Install the package and the pinned Chromium browser:

```sh
npm install --global agentic-screencast
npx playwright install chromium
```

On Linux, Chromium may also require operating-system packages. Playwright can install them with `npx playwright install --with-deps chromium` when you have the required system permissions.

From a source checkout, `npm install` builds `dist/` and `npm link` puts the `agentic-screencast` command on `PATH`, which the skill expects. Without the link, run the same CLI as `node dist/agentic-screencast.js`.

## Capture real browser actions

Use the public `agentic-screencast/capture` module. `recordTake` owns a browser; `capturePage` attaches to an existing Playwright page. The `prepare` callback runs before recording, so authentication and private setup do not appear in the video. Actions operate on Playwright locators, which auto-wait and scroll. The cursor follows real pointer movement, and the click ripple starts on the actual `pointerdown` event. No timestamp or frame coordinate is authored.

```js
import { recordTake } from "agentic-screencast/capture";

await recordTake({
  output: "captures/run.webm",
  prepare: async (page) => { await page.goto("https://your-app.example/run"); },
}, async (take) => {
  await take.click(take.page.getByRole("tab", { name: "Graph" }));
  await take.type(take.page.getByLabel("Search"), "example");
  await take.withFocusCard(take.page.getByRole("tab", { name: "Graph" }),
    { title: "The graph answers a different question",
      body: "It exposes the exact links between steps.", reveal: "type" },
    async () => { await take.click(take.page.getByRole("tab", { name: "Graph" })); });
});
```

A take can also push in on an element, place an explanation card beside it while the real action runs, name a moment for the scenario to refer to, and wait for an asynchronous result without a guessed delay. `type` refuses password fields; perform credential entry in `prepare`. [The runnable local example](example/live-capture.mjs) shows the complete flow without a live service, and `agentic-screencast help capture` is the API guide. The output WebM is a normal `video` scene input.

Capture writes `<take>.marks.json` beside the WebM. Named moments and element rectangles let the scenario address a recorded action with `@name`; `cameraMoves` records focus and unfocus motion already visible in the take, so `lint` can distinguish it from an unexplained screen change. The marks file also names the script that recorded the take. When the scene supports live camera recording, the build re-runs that script with the camera performed in the browser, keeping small text sharp. `help capture` lists the supported scenes and the fallback to a push-in over the recorded pixels.

## Build a video

For a filmed code walkthrough, the build report links spoken beats to sampled browser frames and the decoded export size. [Reading code-tour frame observations](docs/reference.md#code-tour-frames-and-narration).

The scenario is the assembly source. Generated slides and build data live beside it and are replaced on the next build; recorded clips are referenced from it.

```sh
agentic-screencast build --source story.md --out video.mp4
```

Use the free `stub` voice while editing. It produces silence with a deterministic duration and never calls a network service:

```sh
agentic-screencast build \
  --source story.md \
  --voice-json '{"engine":"stub","name":"silent","cps":15}' \
  --out draft.mp4
```

Preview prepared narration for free with `script --source story.md --speech --json`; [pronunciation](docs/pronunciation.md) keeps exact identifiers and captions separate from spoken variants. `schema pronounce` describes dictionary rules.

Copy a scenario into your video workspace first; the command does not invent `story.md`. `--keys-only` returns keys instead of an MP4, but still synthesizes missing audio. Keep the explicit stub voice for a free check.

Build one scene from the scenario below during iteration, with an explicit free voice:

```sh
agentic-screencast build --source story.md --only e1 --out e1.mp4 --voice-json '{"engine":"stub","name":"silent","cps":15}'
```

Preview frames without synthesizing speech: `frames --source story.md --scene e1 --out e1.png` renders only that scene, while `frames --source story.md --except e1 --out sheet.png` makes a sheet of the others. A video preview includes its subtitle and overlay when the scene has speech or an overlay. The sheet reports a large flat empty band for drawn scenes, except intentional trailer cards.

## Scenario format

Speech is ordinary prose. A paragraph is a beat with its own recording, duration, and cache key. Visual timing can follow beat anchors such as `b2`, so a new voice or speaking rate moves the picture with the audio.

```markdown
# Product tour
voice: {"engine":"recorded","name":"narrator"}

## e1 · slides.compare
kicker: Why it matters
title: One source for picture and sound
left: Separate timelines (bad) :: drift after every voice edit
right: One scenario (good) :: audio defines duration | visuals follow beats
at: b1 b1 b2

The first beat introduces the problem.

The second beat reveals the result.

## e2 · slides.chapter
title: The next step
body: Show the result

Now move to the result.
```

Speech sets the length of a scene; slides, pages and recorded clips are the picture. What else a scenario can say, and where each field is described:

| To learn about | Read |
|---|---|
| Scene kinds, build flags and the commands that check a scenario | `agentic-screencast help video` |
| Real browser actions recorded with Playwright | `agentic-screencast help capture` |
| Camera, spotlight, cards, loupe, slowing and stopping time | `agentic-screencast help overlay` |
| Slide kinds, live backgrounds and device frames | `agentic-screencast help slides` |
| A vertical or square film, and legibility on a phone | `agentic-screencast help vertical` |
| Subtitles, titles, callouts, stickers, hand-drawn marks | `agentic-screencast help text` |
| Transitions between scenes | `agentic-screencast help transitions` |
| Music, sound accents and loudness | `agentic-screencast help sound` |
| Themes, fonts and colour grading | `agentic-screencast help themes`; which look a film should have and which clichés to avoid — [the visual-design guide](docs/visual-design.md) |
| Motion: order, curves, springs, transitions, named effects, composition recipes by genre | [the motion-design guide](docs/motion-design.md) |
| Narration: engines, pace, pronunciation, your own voice | `agentic-screencast help voice` |
| A film for a web page | `agentic-screencast help web` |
| The machine-readable contract of every scene kind | `agentic-screencast schema` |
| The scenario grammar, provider and voice-engine contracts, environment variables | [the reference](docs/reference.md) (in Russian: [README.ru.md](README.ru.md)) |
| How to make a film worth watching, genre by genre | [the skill](skills/agentic-screencast/SKILL.md) and the documents it points to |

```sh
agentic-screencast help video
agentic-screencast help capture
agentic-screencast help overlay
agentic-screencast help slides
agentic-screencast help vertical
agentic-screencast help text
agentic-screencast help transitions
agentic-screencast help sound
agentic-screencast help themes
agentic-screencast help voice
```

Inspect the machine-readable contract and parsed scenes before a paid or lengthy build:

```sh
agentic-screencast schema
agentic-screencast scenes --source story.md
agentic-screencast script --source story.md
```

## Discover tools and stage the material

Start with the [knowledge map](docs/knowledge.md), [directing](docs/directing.md) and [combinations](docs/combinations.md): material, viewer understanding and feeling, development, staging, coordinated actions, then tools. The [complete atlas](docs/atlas.md) lists the runtime vocabulary and every packaged scenario and template. It preserves the original craft rules, counterexamples and research as linked references.

```sh
agentic-screencast atlas --out ./tool-atlas
agentic-screencast atlas --json
agentic-screencast help directing
agentic-screencast help combinations
```

Open `tool-atlas/index.html` to play native slide and overlay previews. Add `--transitions` to render transition films through the normal builder; the default gallery is fast and silent. Examples demonstrate possibilities, not a universal film recipe.

## Compose explanations and interface scenes

[Directed scenes](docs/directed-scenes.md), also available as `agentic-screencast help composition`, maps a viewer's question to Report compositions, including predicate branches and event-driven lifecycles, stable groups/slots and ten timed actions. A report scene binds those actions to measured narration: values copy, move, change and reach their consumer beside the relevant code. The [three complete examples](example/directed-compositions/README.md) combine them with existing perspective, dolly, 3D entrances and transitions. These compositions require Agentic Report 0.22.0 or newer; the guide gives the installation command.

Every system interface first appears as its complete application screen in any format, then the film moves to a detail whose location has been established. Automatic portrait conversion of pages and capture takes now fits the whole opening screen and smoothly enters the detail path without removing initial actions. Captions stay at output size. The [interface overview example](example/interface-overview/README.md) shows the full screen, travel and close-up. Native portrait pages still need the same authored introduction; unmarked supplied clips keep their existing crop path.

## Record narration

The `recorded` engine addresses each take by beat text. The recording UI binds only to loopback and stores normalized 48 kHz mono WAV files in the configured data directory.

```sh
agentic-screencast record --source story.md
```

The page opens while video takes, mark files, or other scene material are still missing. It lists the affected scene IDs, missing files, and what to create; ready scenes remain recordable. A normal build still requires every referenced material.

By default, cache, recordings, and output live in `.agentic-screencast/` under the current working directory. Set `AGENTIC_SCREENCAST_HOME` to choose another location; the other environment variables are listed in the [Russian reference](README.ru.md).

## Verify the result

```sh
agentic-screencast check --source story.md
agentic-screencast order --source story.md
agentic-screencast verify
agentic-screencast voice-check
agentic-screencast provider-check 'python3 /path/provider.py'
```

`check` evaluates the settled frame using thresholds declared by its material provider; a finished `video` clip is reported as outside that frame criterion rather than failed. `order` verifies reveal timing. `verify` checks deterministic rendering, animation, frozen time, and seeking against real Chromium frames.

These source checks use estimated beat timing; inspect the finished MP4 for actual audio/visual agreement. Their coverage is partial: `check` does not inspect video clips, and `order` skips MHTML and video scenes, exiting with code 2 when nothing is applicable.

The build report beside the MP4 includes `audit.expected` and `audit.measured` for decoded video frames, final audio/video durations and WebVTT chapter cues. Review `audit.issues` and `warnings`: a mismatch is named with its measured values. For measurable sound, `audio.encoded.truePeak` comes from the final AAC and must be at most −1 dBTP; `audio.loudness.measured` is the achieved final level. Silence has a null peak, and `audio: false` has no sound measurement. An empty audit does not replace watching the film or checking its captions.

Use `stills: @saved :: confirm the result` in a video scene to request a control frame at a named take mark. A full build writes these frames beside the MP4 and reports each frame's `scene`, `moment`, film `time`, note, and file. `lint` also flags a clip piece that crosses an unnamed mark, an abrupt unmarked screen change, a top title over an interface, and text typed too quickly to read.

## Voice and secret boundary

Voice engines read credentials from the environment. Never put a key in `voice` or `--voice-json`: voice data is included in cache identity and build reports. The built-in SpeechKit engine reads `CLOUD_KEY`; `stub`, `recorded`, and supported local engines need no network key.

Changing text, voice data, a recorded take, rendering settings, page bytes, Chromium, ffmpeg, or product source invalidates the affected cache entries by design.

## Development

```sh
npm ci
npm run ci:verify
```

`ci:verify` builds the CLI and recording UI, checks types, lint and browser-free unit tests, then verifies the npm candidate and static landing without installing Chromium. The scheduled nightly workflow runs the Chromium and video E2E tests, the product suite and the full browser site check. For a focused local run, install Chromium with `npx playwright install chromium` and use `npm run e2e`. `pack:check` installs the exact candidate into an isolated consumer and exercises its public CLI.

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and the [release runbook](docs/RELEASING.md) before submitting changes or publishing a version.

## License

Agentic Screencast is licensed under [GPL-3.0-or-later](LICENSE). The GPL license matches the distributed `ffmpeg-static` dependency.

For a contracted voice-over or silent export, pass the same `--narration spoken|silent` to build and handover. Spoken mode checks a measured sample of each source beat against the encoded mix. The receipt gives its engine, position, level and correlation. A stub, inaudible sample or unrelated soundtrack fails handover. This measures signal presence, not pronunciation.

Use the native code scene with file and lines, or generate a safe HTML excerpt for a custom page with `agentic-screencast code-fragment --file source.ts --lines 3-10`. Put the result inside a named scene target. Pass `--code-style` to both build and handover for a technical walkthrough. Browser observations measure distinct visible token colours per block at sampled beats independently of expression focus; the gate rejects monochrome blocks. Use a page with stable code for line-by-line narration.
