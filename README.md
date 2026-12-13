# Agentic Screencast

**English** | [Русский](README.ru.md)

Agentic Screencast is a video-building CLI for AI agents. An agent turns a product, prototype, idea, or research finding into a scenario, builds a video presentation, checks the result and hands the viewer an MP4. Use it for walkthroughs, visual explanations, trailers, silent shorts and narrated presentations.

The agent owns research, writing and review. The CLI turns declared scenes into web pages, generates speech or uses recordings, derives timing from audio, renders frames in Chromium and joins them into an MP4. Structured schemas and JSON build reports let the agent inspect inputs and results without operating a video editor.

The Playwright capture API records real browser actions with a cursor and click ripple driven by the same input events as the application. The CLI then assembles those clips or renders saved pages from a declarative scenario. Unchanged scenes can be cached and rebuilt independently.

## Give the task to an agent

Start with the [Agentic Screencast skill](skills/agentic-screencast/SKILL.md), the [agent entry point](AGENTS.md), and a [small scenario](example/agent-video.md). A request naming a product or feature is enough to begin. The agent can inspect available sources and ask only about missing access or a consequential decision. Use the local stub when a draft needs timing without real speech.

The skill points to the [production route](docs/workflows.md) for a standalone or delegated film, a revision, or verification. You can ask Claude Code or Codex to install it and make a one-minute film about your export feature.

With Moira connected, the skill [checks the workflow against this repository](docs/workflows.md#use-moira-when-connected) and runs `moira/agentic-screencast-video`. The npm package includes the [definition](skills/agentic-screencast/agentic-screencast-video.json) and its version check. Standalone production is available without Moira.

## Install

You need Node.js 20 or newer. Install the package and the pinned Chromium browser:

```sh
npm install --global agentic-screencast
npx playwright@1.66.0 install chromium
```

On Linux, Chromium may also require operating-system packages. Playwright can install them with `npx playwright@1.66.0 install --with-deps chromium` when you have the required system permissions.

From a source checkout, `npm install` builds `dist/` and `npm link` puts the `agentic-screencast` command on `PATH`, which the skill expects. Without the link, run the same CLI as `node dist/agentic-screencast.js`.

## Try a short film

Can a bakery halve the price of its remaining bread and still make the same money? A working example tests that idea against the number of loaves sold. Run these commands in an empty project directory. They use local pages and a silent timing voice. No account or Report installation is needed.

```sh
agentic-screencast new pitch --cinematic
agentic-screencast plan --source film.cinematic.json
agentic-screencast script --source film.cinematic.json --visual --scene value --audience
agentic-screencast animatic --source film.cinematic.json --scene value
agentic-screencast build --source film.cinematic.json --narration silent --out bakery.mp4
```

The sample words and pages are in Russian. Edit them together. The animatic previews the turn in the story and its joins, with generated sound by default. The last command makes a full MP4 without an audio track. See [Cinematic scenes](docs/cinematic.md) or `agentic-screencast help cinematic` for naming subjects, syncing a recording and controlling effects.

For a single shot with your own heading use `agentic-screencast new pitch --title "Your title"`. Add `--cinematic` for JSON and `title.html`. `plan` reports the source of each cinematic direction. For slides, Report or detailed camera instructions, `agentic-screencast new pitch` creates a Markdown starter. Replace its prompts or save the [example below](#scenario-format) as `story.md`. Add `--checklist` to either starter if you want a checklist.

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

Start with `agentic-screencast plan --source story.md` to see the selected scenes, frame, output, effective voice, narration and caption settings before build. Use `captions: {"style":"none","srt":true}` for a clean picture and a separate subtitle file. The plan reads built-in source metadata without generating files, calling the voice engine or executing external scene providers. A scenario that uses one of those providers needs the ordinary build path for provider validation.

Use `agentic-screencast voices --all` to compare built-in voices without calling a speech service. For OpenAI, the plan shows the voice and model. For SpeechKit, it shows the name, synthesis language and speed. For `say`, it shows the effective system voice. For `recorded`, planning and preparation check the recordings needed by the selected beats.

The scenario is the assembly source. Generated slides and build data live beside it and are replaced on the next build; recorded clips are referenced from it.

```sh
agentic-screencast build --source story.md --out video.mp4
```

Build uses the free local `stub` if no voice is configured. To preview an explicitly voiced story at no cost, select the stub and its deterministic pace:

```sh
agentic-screencast build \
  --source story.md \
  --voice-json '{"engine":"stub","name":"silent","cps":15}' \
  --out draft.mp4
```

Read `script --source story.md --speech --audience` as one continuous narration before synthesis. For an edit, add `--around id` to read the passage with its neighbours. Use [`script --visual --around id`](docs/reference.md#review-a-join) for neighbouring shots, including silent ones. Add `--timing-from film.mp4` for playback ranges. [Develop an analysis](docs/scenario-playbook.md#build-the-argument-before-the-shots) before assigning screen time. Timed subtitles can span several cues per recording.
Preview prepared narration for free with `script --source story.md --speech --json`; [pronunciation](docs/pronunciation.md) keeps exact identifiers and captions separate from spoken variants. `schema pronounce` describes dictionary rules.

Copy a scenario into your video workspace first; the command does not invent `story.md`. `--keys-only` returns keys instead of an MP4, but still synthesizes missing audio. Keep the explicit stub voice for a free check.

Build one scene from the scenario below during iteration, with an explicit free voice:

```sh
agentic-screencast build --source story.md --only e1 --out e1.mp4 --voice-json '{"engine":"stub","name":"silent","cps":15}'
```

Preview frames without synthesizing speech: `frames --source story.md --scene e1 --out e1.png` renders only that scene, while `frames --source story.md --except e1 --out sheet.png` makes a sheet of the others. A video preview applies the configured subtitles and overlays. The sheet reports a large flat empty band for drawn scenes, except intentional trailer cards.

## Scenario format

Speech is ordinary prose. A paragraph is a beat with its own recording, duration, and cache key. Visual timing can follow beat anchors such as `b2`, so a new voice or speaking rate moves the picture with the audio.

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

Use `@moment break-even` to name a beat. On an authored page, `@hold price` followed by `@with quantity for 1.5s` in the same paragraph asks the build to verify that both objects stay visible together. [The reference](docs/reference.md#code-tour-frames-and-narration) explains how to address them.

On `<html data-sc-page>`, use `window.renderAt(t, timeline)` for a seekable drawing. The optional [page helpers](docs/directed-scenes.md#javascript-on-the-scene-clock) compute progress and a shared crop. TypeScript authors can import `AuthoredPageTimeline` from `agentic-screencast/page`.

To integrate a workflow, use `agentic-screencast slides --source story.md --json` for [prepared scene files](docs/reference.md#prepared-scenes). It prepares the material without synthesizing narration. Use `plan` for a settings check that writes nothing.

Speech normally sets the length of a scene. A silent page or chapter uses `duration` in seconds. Use these guides to choose the material and timing.

| To learn about | Read |
|---|---|
| Scene kinds, build flags and the commands that check a scenario | `agentic-screencast help video` |
| Timed HTML and clips in a `.cinematic.json` film | `agentic-screencast help cinematic` and `agentic-screencast schema cinematic` |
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
agentic-screencast script --source story.md --visual --scene e1
agentic-screencast script --source story.md --visual --audience
```

## Discover tools and stage the material

Start with the [knowledge map](docs/knowledge.md), [directing](docs/directing.md) and [combinations](docs/combinations.md): material, viewer understanding and feeling, development, staging, coordinated actions, then tools. The [complete atlas](docs/atlas.md) lists the runtime vocabulary and every packaged scenario and template. It preserves the original craft rules, counterexamples and research as linked references.

```sh
agentic-screencast atlas --out ./tool-atlas
agentic-screencast atlas --find slides.hero
agentic-screencast atlas --json
agentic-screencast help directing
agentic-screencast help combinations
agentic-screencast craft overview
agentic-screencast craft pitch
agentic-screencast craft opening
agentic-screencast craft --find "continuity"
```

Open `tool-atlas/index.html` to play native slide and overlay previews. Add `--transitions` to render transition films through the normal builder; the default gallery is fast and silent. Examples demonstrate possibilities, not a universal film recipe.

## Compose explanations and interface scenes

Use `agentic-screencast craft page` to design an original model or `craft story` for a silent image. Compare short measurements at a shared scale. Follow the [production routes](docs/workflows.md) for local review and delivery.

[Directed scenes](docs/directed-scenes.md), also available as `agentic-screencast help composition`, maps a viewer's question to Report compositions, including predicate branches and event-driven lifecycles, stable groups/slots and ten timed actions. A report scene binds those actions to measured narration: values copy, move, change and reach their consumer beside the relevant code. The [three complete examples](example/directed-compositions/README.md) combine them with existing perspective, dolly, 3D entrances and transitions. All `report` scenes require Agentic Report 0.22.0 or newer. For source contract 2 and precise timing of isolated models, [install Agentic Report 0.25.0](docs/directed-scenes.md#choose-the-report-compiler) in the film project.

Use a whole application view when the viewer needs to locate a control or result, then move toward the named detail. Automatic portrait conversion of pages and capture takes now fits the whole opening screen and smoothly enters the detail path without removing initial actions. Captions stay at output size. The [interface overview example](example/interface-overview/README.md) shows the full screen, travel and close-up. Native portrait pages can establish their own overview. Unmarked supplied clips keep their existing crop path.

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

Use `check` for layout, readability and focus bindings on drawn pages. It reports supplied video separately. `order` checks reveal timing, skips MHTML and video and exits with code 2 when nothing applies. `verify` checks deterministic rendering, animation, frozen time and seeking in Chromium.

Source checks use estimated beat times. To inspect the final cut, keep the full build report beside the MP4 and use the same source. The commands below verify the inputs and export before using measured times. Start with the [local timeline](docs/workflows.md#read-the-cut-as-text). Use `review --audience` with the same files to prepare a first retelling without production hints.

```sh
agentic-screencast review --source story.md --film video.mp4
agentic-screencast delivery --source story.md --out video.mp4
agentic-screencast script --source story.md --visual --audience --timing-from video.mp4
agentic-screencast frames --source story.md --scene e1 --at @break-even --timing-from video.mp4 --out price.png
```


The build report beside the MP4 includes `audit.expected` and `audit.measured` for decoded video frames, final audio/video durations and WebVTT chapter cues. Review `audit.issues` and `warnings`: a mismatch is named with its measured values. For measurable sound, `audio.encoded.truePeak` comes from the final AAC and must be at most −1 dBTP; `audio.loudness.measured` is the achieved final level. Silence has a null peak, and `audio: false` has no sound measurement. An empty audit confirms the measured properties. Use current captions, authored scenes and beat observations to check meaning and synchronization.

Run `agentic-screencast handover story.md --film video.mp4` for the full technical checks, lint and `checklist.md` headed `# Film checklist`. Other lists are advisory. Add `--checklist` to require the file or use `--technical` to skip standalone lint and the optional checklist. See [production routes](docs/workflows.md).

Pass the requested `--narration spoken|silent` to both build and handover. Spoken mode checks samples of each beat against the encoded mix. Pronunciation remains unverified. Silent mode requires the stub and omits the audio stream. Setting `audio: false` on its own can still invoke a paid voice for timing. For a filmed code walkthrough, add `--code-style` to both commands to measure syntax colours and contrast. Use `code-fragment --file source.ts --lines 3-10` in custom HTML.

For a website, `agentic-screencast web video.mp4 --out web` carries a verified build SRT into a WebVTT captions track separate from chapters. Supply `--captions edited.vtt` or `--captions edited.srt` for your own text. `--mute` drops audio.


Use `stills: @saved :: confirm the result` in a video scene to request a control frame at a named take mark. A full build writes these frames beside the MP4 and reports each frame's `scene`, `moment`, film `time`, note, and file. `lint` also flags a clip piece that crosses an unnamed mark, an abrupt unmarked screen change, a top title over an interface, and text typed too quickly to read.

## Voice and secret boundary

For OpenAI, try `agentic-screencast plan --source story.md --voice-json '{"engine":"openai","name":"marin"}'`. Planning is free. Building sends uncached narration to the selected service and can incur charges. Tell listeners when the voice is AI-generated.

On macOS or Linux, run `agentic-screencast voices --setup openai` or `agentic-screencast voices --setup speechkit` on your own machine. Open the printed local link and enter your key there. The form saves a private plain-text file outside the project. Run `agentic-screencast paths` to locate it. The environment and local `.env` take priority. For Windows or automation set `OPENAI_API_KEY` or `CLOUD_KEY` in the environment. See `help voice` and [voice permissions](docs/workflows.md#voice-and-permissions).

Keep secrets out of chat, scenarios and command arguments. Voice data contributes to cache identity and build reports. Local voices and the silent draft need no API key.

Changing text, voice data, a recorded take, rendering settings, page bytes, Chromium, ffmpeg, or product source invalidates the affected cache entries by design.

## Development

```sh
npm ci
npm run ci:verify
```

`ci:verify` builds the CLI and recording UI, checks types, lint and browser-free unit tests, then verifies the npm candidate and static landing without installing Chromium. The scheduled nightly workflow runs the Chromium and video E2E tests, the product suite and the full browser site check. For a focused local run, install Chromium with `npx playwright install chromium` and use `npm run e2e`. `pack:check` installs the exact candidate into an isolated consumer and exercises its public CLI.

See [CONTRIBUTING.md](https://github.com/witqq/agentic-screencast/blob/main/CONTRIBUTING.md), [SECURITY.md](https://github.com/witqq/agentic-screencast/blob/main/SECURITY.md), and the [release runbook](https://github.com/witqq/agentic-screencast/blob/main/docs/RELEASING.md) before submitting changes or publishing a version.

## License

Agentic Screencast is licensed under [GPL-3.0-or-later](LICENSE). The GPL license matches the distributed `ffmpeg-static` dependency.
