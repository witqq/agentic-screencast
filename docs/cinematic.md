# Cinematic scenes

Decide what the viewer should follow. Name the subject in the source and attach the change to a word or action. For a continuing series, inherit its framing and style. Choose a different treatment only where the material needs it.

Use motion scenes inside the [same Markdown](reference.md#how-the-input-is-organised) as slides, Report and pages. An explicit seam joins adjacent motion scenes. A different provider in between breaks the join.

For your own material, `new --cinematic --title "Your title"` creates one four-second scene and a local `title.html` in a fresh directory. Replace the opening with your material as needed. Run `build --check` to see each scene’s direction, `directionFrom` (scene, film, genre or default), theme, captions and effects. Set `direction` on just one scene for a local change. Sound is separate from effects.

Use `motion.*` for staging around a subject and its cues. To coordinate overlapping recordings or independent timed actions, put [`events`](staging.md) on a regular scene such as `page` or `video`. The two kinds of scene can share a film. Each keeps its own grammar.

## Try the bakery example

Example. A bakery has six loaves left. Selling two at full price brings in 240 rubles. Let viewers predict how many loaves must sell at half price before showing the answer. Use this sequence when a prediction helps explain a threshold. In a briefing where the answer is urgent, lead with the number instead.

Run in an empty directory with Chromium installed. The starter includes local HTML, styles and Russian text. No Report or speech service is needed.

```sh
agentic-screencast new pitch --cinematic --no-defaults
agentic-screencast build --check story.md --only value
agentic-screencast frames story.md --strip
agentic-screencast frames --source story.md --scene value --at result --out price.png
```

Read the [strip](staging.md) across the price change. Check whether the viewer can see both the discount and the quantity that restores revenue. The sheet shows each side of a join separately. The JSON lists cue times and estimated narration. Open `price.png` for the selected result.

If a person needs a short MP4 of the motion and nearby cuts, run `agentic-screencast animatic --source story.md --scene value`. It builds the selected motion scene and its neighbours before extracting up to about six seconds. Without `--scene`, it takes the first motion scene with `climax: true`, otherwise the one with the most beats. It reuses recorded clips and uses a local timing voice with any enabled music and accents. Add `--narration silent` for zero audio streams. Only `animatic --narration spoken` uses the configured narrator, which may incur charges. Read `windows` and `approximate` in the JSON for coverage and timing limits. For observations of the complete export, read the `timeline` file returned by `build`.

Choose a starter only if it matches the task. Use --cinematic for staged motion. All starters use story.md. Use --format vertical or --format square to set the frame, --lang for language. Localize both speech and the visible HTML.

| Starter | Question or event | Default direction |
|---|---|---|
| `product-demo` | Can two friends book the last pottery wheels? | `product-cinema` |
| `pitch` | Would a discount help sell the remaining bread? | `pitch` |
| `explainer` | Why does one pedal turn rotate the rear sprocket twice? | `technical` |
| `release` | Rotate three photos and leave the fourth alone | `pitch` |
| `trailer` | A lighthouse keeper hears his own voice on the radio | `vertical-burst` |
| `reel` | Fold one sheet three times and count the layers | `vertical-burst` |

## Write one scene

Save this as `price.md` beside the generated film. It uses the same price page and stylesheet. The first beat halves the price. The next one points out the matching total. Try `agentic-screencast frames --source price.md --scene value --at @change --out total.png`.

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

Give each motion scene an id and kind in the heading, a material source relative to the scenario, and narration or a duration in seconds. Each @cue belongs directly above the phrase it accompanies.

- Choose `reveal` to bring something into view, `transformation` for a change of state, `assembly` to join parts, `mechanism` to trace a cause, `contrast` to compare and `proof` for an observable result.
- Write each phrase directly below its cue. An optional line starting with `~ ` overrides pronunciation for this beat, keeping caption text intact. A unique scene-local `moment` starts with a lowercase Latin letter and uses lowercase letters, digits and hyphens. A named moment travels with the words.
- On a page with `data-sc-page`, use `data-at="@change"` to bind an animation to the named phrase. For a cue that deliberately follows a position, use `data-at="b2"` with at least two beats. On HTML, set `data-cinematic-target="benefit"` on the element named by `target`. Subsequent beats inherit the target until you name another. Use `<html data-sc-page>` for `data-at="b2"` reveals. Scope styles to the material, for example `[data-cinematic-target="benefit"]`. Broad selectors like `div + div` can also paint over the camera and captions. For custom motion draw the current state from `window.renderAt(t, timeline)` on the [scene clock](directed-scenes.md#javascript-on-the-scene-clock).
- Omit `motion` for automatic staging. Request `inspect` for a closer look, `highlight` to direct attention, `kinetic` for HTML lettering, or `still` to leave the beat free of added motion. A visible subject is required for the first three. Set `effects: false` on a scene or film to turn off automatic effects. Explicit motion, authored animation and sound have separate controls.
- An explicit `inspect` takes priority over an automatic move. The plan reserves at least 0.35 seconds to move and 0.8 seconds to hold, even after measuring a short recording. Closer inspections share one view. Give the group either all HTML targets or all areas. To see the targets separately, leave at least 1.15 seconds between moves.
- `visualScript` lists the planned events. `frames --at` accepts `intro`, `action`, `result`, `outro` for staged subjects, or a beat, named moment, fraction or time. A short scene can share an action and result. For precise selection use `b2+0.3` or `@change`.
- With speech, `duration` is a minimum in seconds. For a pause, give the next scene `duration: 2`. Duration must be positive and at most 600. You can hold a video frame with `freezeAt: @saved` or a numeric second. Keep `mark` for moving takes.

## Sync a recorded action

Suppose `booking.webm.marks.json` names the moments `opened` and `saved` and contains rectangles for `counter` and `receipt`. Keep that file beside `booking.webm`. Insert the following scene into a film that has this recording.

```md
## reserve · motion.proof
material:
  source: booking.webm

@cue {mark: "@opened", target: counter}
Two seats left.

@cue {mark: "@saved", target: receipt, motion: inspect}
We take both.
```

`mark` selects **when** in the take. `target` selects **where** to look. A beat can use either independently. A capture rectangle is mapped into the centred cover crop. Inline `material.marks` such as `{"opened":0.5,"saved":3.2}` and `material.targets` such as `{"receipt":{"area":[0.2,0.3,0.4,0.15]}}` override matching sidecar entries. An area is left, top, width and height in fractions of the fitted frame. Keep the whole rectangle inside the frame.

Use WebM, MP4, MOV or MKV. List marks in recording order. The builder aligns the intervening footage to measured beat starts and holds the last marked frame through the rest of the scene. Repeating a mark creates a hold. Use `mark` for every required time anchor, even when the target has the same name.

## Shape the cut and sound

- A scene `direction` overrides film `direction`, then the genre default above. With neither, the default is `product-cinema`. Other directions are `kinetic-poster`, `warm-terminal` and `editorial`. A direction supplies defaults for staging, theme, captions, sound and the next join.
- The **incoming** scene can set `seam` to `cut`, `continuity`, `reveal`, `scale`, `surge` or `dissolve`. For continuity, name the same HTML target at the end of one scene and the start of the next. Otherwise the transition uses a push. An outgoing scene with automatic effects disabled defaults to a cut.
- Use `frame: {"width":1080,"height":1920,"fps":30}` for a portrait film. Optional `scale` controls capture density. `zone` accepts `platform` for feed controls or `plain` for even margins. A film or scene `look` accepts a preset or a combination of `preset`, `grade`, `grain` and `vignette`. Letterbox `bars` belong to a wide film.
- Captions default to `everywhere: true`. Set `captions.style` to `subtitle`, `karaoke`, `bar` or `none`. Use `position` (`auto`, `top`, `middle`, `bottom`), `size` (0.8–1.6) and `look` (`outline`, `plate`). For a separate subtitle file without burned text, set film `captions: {"style":"none","srt":true}`.
- `sound: false` disables generated music and accents. Tune them together or separately, for example `sound: {"music":"room","accent":false,"level":-28,"duck":16}`. Music choices are `pulse`, `drive`, `groove`, `room` or `false`. Accents are `impact`, `hit`, `key`, `page` or `false`. Level ranges from −50 to −6 dB, ducking under speech from 6 to 40 dB. A scene can override film settings.
- Omit `voice` for local stub timing or set `voice: {"engine":"stub","cps":13}`. For speech, choose an authorized engine and name. Set `lang` and optional `pronounce` for [pronunciation](pronunciation.md). Preview with `speechPlan`. A regular build can invoke a configured voice even with `audio: false` or `--keys-only` because timing uses the audio. For a silent build of a voiced film, add `--voice-json '{"engine":"stub"}' --narration silent`.

## Check the full film

```sh
agentic-screencast build --source story.md --narration silent --out bakery.mp4
agentic-screencast review bakery.mp4 --around value
```

`build --only value` lets you iterate on one scene while keeping the timing allowance for its neighbours. Use a full build for delivery. Keep its report, source pages, referenced assets and mark files intact. `frames --timing-from film.mp4` verifies the export and inputs before extracting the frame. Read [the timeline](workflows.md#read-the-cut-as-text) across the change. Check how long the viewer has to understand why four loaves are enough. State any missing visual evidence.

For other ways to stage a change, open the editable [type](../example/motion/kinetic-typography.md), [mask](../example/motion/masked-reveal.md), [mechanism](../example/motion/mechanism-data.md), [continuity](../example/motion/transformation-continuity.md) and [portrait](../example/motion/vertical-reel.md) examples with their sibling `pages/` folder.
