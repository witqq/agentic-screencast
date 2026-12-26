# Agentic Screencast

**English** | [Русский](README.ru.md)

Agentic Screencast is a video-building CLI for AI agents. An agent turns a product, prototype, idea, or research finding into a scenario, builds a video presentation, checks the result and hands the viewer an MP4. Use it for walkthroughs, visual explanations, trailers, silent shorts and narrated presentations.

The agent owns research, writing and review. The CLI turns declared scenes into web pages, generates speech or uses recordings, derives timing from audio, renders frames in Chromium and joins them into an MP4. Structured schemas and JSON build reports let the agent inspect inputs and results without operating a video editor.

The Playwright capture API records real browser actions with a cursor and click ripple driven by the same input events as the application. The CLI then assembles those clips or renders saved pages from a declarative scenario. Unchanged scenes can be cached and rebuilt independently.

## Give the task to an agent

Start with the [Agentic Screencast skill](skills/agentic-screencast/SKILL.md), the [agent entry point](AGENTS.md), and a [small scenario](example/agent-video.md). A request naming a product or feature is enough to begin. The agent can inspect available sources and ask only about missing access or a consequential decision. Use the local stub when a draft needs timing without real speech.

The skill points to the [production route](docs/workflows.md) for a standalone or delegated film, a revision, or verification. You can ask Claude Code or Codex to install it and make a one-minute film about your export feature.

For a standalone film, revision or export check, an agent connected to Moira [verifies and runs](docs/workflows.md#use-moira-when-connected) `moira/agentic-screencast-video` unless the caller opts out. The npm package includes its [definition](skills/agentic-screencast/agentic-screencast-video.json) and checker. Local production works without Moira. When another workflow owns the result and needs only a recording, build or inspection, [perform the operation there](docs/workflows.md#delegated-production).

## Install

You need Node.js 20 or newer. Install the package and the pinned Chromium browser:

```sh
npm install --global agentic-screencast
npx playwright@1.66.1 install chromium
```

On Linux, Chromium may also require operating-system packages. Playwright can install them with `npx playwright@1.66.1 install --with-deps chromium` when you have the required system permissions.

From a source checkout, `npm install` builds `dist/` and `npm link` puts the `agentic-screencast` command on `PATH`, which the skill expects. Without the link, run the same CLI as `node dist/agentic-screencast.js`.

## Build a video

Agentic Screencast builds a local film from a Markdown entry file. It can [include independent sections or named passages](docs/staging.md#share-markdown). The compiler resolves cues, prepares pages, checks targets, caches speech and matching scenes, encodes the film and reads the export.

Start with your own script or run `agentic-screencast new --title "First scene" --no-defaults` in an empty directory. For a silent cut, [put two clips in order](docs/staging.md#cut-two-clips). For a drawing, try the [same action in HTML and Canvas](example/staging/story.md).

Before encoding, inspect the sequence with `agentic-screencast frames story.md --strip`. Open `strip.png` and use `strip.json` to locate a cue, frame or join. The [strip guide](docs/staging.md#inspect-the-strip) covers sampling a short window, comparing edits and reading estimated times. No speech is synthesized. The sound labels describe the plan. Run only trusted material and keep the output private.

For an illustrated reading, copy [the staging directory](example/staging/) to a writable project. Run `agentic-screencast frames reading.md --strip --out reading.png` there. Edit a passage in `passages.md`, then [compare by event and find the source of a comment](docs/staging.md#review-a-change). The same material can supply a [plan for local voice takes](docs/staging.md#plan-local-takes). Only the optional Report examples need a separate compiler.

When the cut has been reviewed and production is authorized, build the film.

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

On `<html data-sc-page>`, use `window.renderAt(t, timeline)` for a seekable drawing. The optional [page helpers](docs/directed-scenes.md#javascript-on-the-scene-clock) compute progress and a shared crop. [Named events](docs/staging.md#schedule-events) can overlap a paragraph or one another. Use them to move an object, cue a sound, or combine local voices under one subtitle. TypeScript authors can import `AuthoredPageTimeline` from `agentic-screencast/page`.

For an explanation, [try the words alone and then the action](docs/directing.md#test-an-explanation-in-two-passes). The [reading intervals](docs/reference.md#reading-intervals) in the build timeline show how much of a hold remains outside transitions.

## Choose the material

A bare heading such as `## Platform` gives you a styled slide. Give the scene a stable id and type to control the layout. Use `page` for HTML or `video` for a recording. A single shared page can render multiple states with `window.screencast.state` and `window.screencast.data`. A `motion.proof` scene directs a subject inside HTML or a recording. In a project with Report installed, `report` renders its source and keeps the selected composition in sync. [Source syntax](docs/reference.md#one-scenario) and [motion examples](docs/cinematic.md) show the details.

Start with the [skill](skills/agentic-screencast/SKILL.md). The [knowledge map](docs/knowledge.md) links each decision to its source. Use the [field tables](docs/atlas.md) for precise names, the [offline guides](skills/agentic-screencast/references/) for techniques, and [the integration reference](docs/reference.md#checks) for `agentic-screencast/compiler` and `agentic-screencast/diagnostics`.

The CLI shows only options for a requested operation. Try `agentic-screencast build --help`. To inspect a saved film with the scenario above, run the following in the same folder.

```sh
agentic-screencast review video.mp4 --around e1
agentic-screencast review video.mp4 --audience
```

Other operations produce their own artifacts. `new` writes optional starter material, `animatic` creates a short motion preview, `frames` or `sheet` exports stills, `theme` derives a palette, `snapshot` saves a page, `record` records a person's voice, `voices` selects or configures engines, and `web` prepares playback assets. Run each only when that output is useful.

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

A take can also push in on an element, place an explanation card beside it while the real action runs, name a moment for the scenario to refer to, and wait for an asynchronous result without a guessed delay. `type` refuses password fields; perform credential entry in `prepare`. [The runnable local example](example/live-capture.mjs) shows the complete flow without a live service, and `references/capture.md` is the API guide. The output WebM is a normal `video` scene input.

Capture writes `<take>.marks.json` beside the WebM. Named moments and element rectangles let the scenario address a recorded action with `@name`; `cameraMoves` records focus and unfocus motion already visible in the take, so `build --check` can distinguish it from an unexplained screen change. For repeatable recordings the marks file can also name the recording script. When the scene supports live camera recording, the build re-runs that script with the camera performed in the browser, keeping small text sharp. `references/capture.md` lists the supported scenes and the fallback to a push-in over the recorded pixels.

To [compare takes by event](docs/directed-scenes.md#compare-takes-by-event), import browser timestamps with `await take.events(entries)` before finishing. Align both clips on the input and preserve their different response delays during a pause, replay or slowdown. A take with imported events or viewport padding uses its recorded pixels for camera moves.

## Record narration

The `recorded` engine addresses each take by beat text. The recording UI binds only to loopback and stores normalized 48 kHz mono WAV files in the configured data directory.

```sh
agentic-screencast record --source story.md
```

The page opens while video takes, mark files, or other scene material are still missing. It lists the affected scene IDs, missing files, and what to create; ready scenes remain recordable. A normal build still requires every referenced material.

By default, cache, recordings, and output live in `.agentic-screencast/` under the current working directory. Set `AGENTIC_SCREENCAST_HOME` to choose another location; the other environment variables are listed in the [Russian reference](README.ru.md).

## Voice and secret boundary

OpenAI requests run one at a time by default. [Parallel recording and recovery](skills/agentic-screencast/references/voice.md#parallel-openai-recordings) covers the optional limit of four, possible charges for work in flight and how to retry only a single uncertain request.

Use `agentic-screencast new reel --title "First scene"` to apply [personal starter settings](skills/agentic-screencast/references/vertical.md#personal-starter-settings). `--no-defaults` keeps the template settings. New films can use [GPT-Live or a private voice profile](skills/agentic-screencast/references/voice.md#personal-openai-profile). A saved scenario without a voice keeps its local timing stub. Check the effective selection before allowing any charge.

For OpenAI, try `agentic-screencast build --check story.md --voice-json '{"engine":"openai","name":"marin"}'`. This free preview shows the default model, `gpt-live-1.2`. To continue a Realtime film, set `"model":"gpt-realtime-2.1-mini"` to [reuse recordings and resolve pending requests](skills/agentic-screencast/references/voice.md#parallel-openai-recordings). Building sends uncached narration to the selected service and can incur charges. Tell listeners when the voice is AI-generated.

On macOS or Linux, run `agentic-screencast voices --setup openai` or `agentic-screencast voices --setup speechkit` on your own machine. Open the printed local link and enter your key there. The form saves a private plain-text file outside the project. The paths are `~/.config/agentic-screencast/openai.key` and `~/.config/agentic-screencast/speechkit.key`. Keep their contents private. The environment and local `.env` take priority. For Windows or automation set `OPENAI_API_KEY` or `CLOUD_KEY` in the environment. See `references/voice.md` and [voice permissions](docs/workflows.md#voice-and-permissions).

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
