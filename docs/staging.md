# Stage a change and inspect the cut

Start with the smallest source that shows what changes. Keep the editable decisions in one Markdown file. Use a page for a drawing you control, a recording for an observed action and a Report composition for a model the page already owns. The same film can cut between them.

| Question | Start here | Boundary |
| --- | --- | --- |
| Do the clips read in this order? | [Cut two clips](#cut-two-clips), then [inspect the strip](#inspect-the-strip) | The strip shows each side of a transition separately. |
| Should the change follow a phrase? | A [paragraph and a named moment](reference.md#one-scenario), then `b2` or `@name` where supported | Speech length can change. Check estimates again on the recorded version. |
| What happens at the same time? | [Scene events](#schedule-events), with [local recordings](#overlap-voices) if needed | Ordinary scenes accept `events`. [Directed motion](cinematic.md) has its own cue language. |
| How does an object move between two changing positions? | [One transfer](#move-one-object), in HTML or Canvas | Both contacts must use the same coordinate system. |
| What keeps moving during a pause? | [Separate the two clocks](#choose-the-clock) | Pausing the source leaves presentation time running. |
| Can I reuse the drawing? | [Poses, reactions and camera](#reuse-the-drawing), [standalone timing](#use-the-same-timing-outside-the-film) | Supply the artwork and the points that matter. The helpers compute state at a given time. |

## Cut two clips

Put this `story.md` beside two local recordings. Use the actual filenames. The two scenes follow the clips' lengths with a closing hold. The film has no audio stream. It needs neither a template nor JavaScript.

```markdown
# From input to result
voice: {"engine":"stub"}
audio: false

## input · video
file: start.mp4
fade: none

## result · video
file: finish.mp4
transition: cut
fade: none
```

Run `agentic-screencast build story.md --check` for the settings and `agentic-screencast frames story.md --strip` for the cut. Check the last state of the first clip and the first of the second. A discontinuity in scale can hide where the action continued. For a selected portion, set `from` and `to` on that clip. For a stopped image, set `freezeAt` and give the viewer time with `duration`. See [video inputs](../skills/agentic-screencast/references/video.md).

## Inspect the strip

Copy the [staging example](../example/staging/story.md) with [route.html](../example/staging/route.html) and [crossing.html](../example/staging/crossing.html) into a writable directory. Run these there on trusted material. The first scene shows a dispatch route. The second uses the same timing for a drawing.

```sh
agentic-screencast frames story.md --strip --out cut.png
agentic-screencast frames story.md --strip --scene crossing --from 0.8 --to 3.2 --every 0.2 --inspect --out before.png
agentic-screencast frames story.md --scene crossing --at @flight.end --out contact.png
```

Change `receiver` in the shared `data` and repeat the same window with a separate output.

```sh
agentic-screencast frames story.md --strip --scene crossing --from 0.8 --to 3.2 --every 0.2 --inspect --compare before.json --out after.png
```

Look at the clean frame at contact, then one on either side. Does the same object arrive, stay attached and move with the recipient? A pixel difference says only that the image changed. If the time moved, also inspect the **new** event boundary by name. Comparison pairs the same scene ID and local second, even when an earlier cut moved. A missing pair means the earlier selection lacked that sample.

- Without `--scene`, times refer to the film. `--except id` removes that scene from the selection. With `--scene id`, times start at zero for that scene and omit film music, global accents and neighbouring joins. Check the whole cut for those. Use the same `--lang` and `--format` as the intended output.
- `--from` includes the start, `--to` excludes the end. A positive `--every` in seconds samples on that grid, rounded up to frame ticks, at most once per frame. Omit it to include edges, midpoint, cue starts, speech and caption midpoints and transition samples where available. Narrow the window or reduce the step for a quick movement. Use `--at` or `--timing-from` separately from `--strip`.
- `cut.png` is the first sheet. `cut-frames/` holds clean PNGs and further sheets. `cut.json` lists them. Keep this set together in its original location for comparisons. Use another output name to keep a version or when an existing file has been edited. Repeated runs can reuse clean frames and object bounds while rebuilding the sheet. The cache checks rendering inputs, including local resources loaded by a page. Keep the working directory and cache stable.
- The renderer samples the requested window without first exporting the film. It may still prepare sources and read durations outside the window. It runs trusted page and provider code. It does not request speech. Keep private paths, pictures and production text local.

### Read the manifest

In `frame-strip/1`, read `timebase`, `fps`, `scenes`, `joins` and `cues` first. A cue has a kind, ID, interval and timing basis. A measured WAV length can still start after an estimated beat. A scheduled caption may have a different interval from its voice. `audio: false` means even listed sounds will be muted. The sheet has no playback.

For each entry of `frames`, `time` uses the selection clock, `at` and zero-based `frame` locate the scene sample, and `source` on a clip points into the input. Check `active`, `objects`, `warnings`, `cached` and, for comparisons, `previous`. Review `unsampled` for short cues between samples. Open the clean PNG to judge the layout.

`--inspect` draws sampled paths, bounds and the safe area or frame. Mark HTML with `data-sc-object="name"`. In Canvas call `timeline.track("name", {x, y, width, height}, ctx)` **inside** the transformed layer. Use an axis-aligned canvas without borders, padding or fitted bars. Without a context, supply viewport CSS pixels. A rectangle can signal a crop, overlap, duplicate name or intrusion into the safe area. It ignores transparent edges, masks and intervening objects. Check a missing caption against the chosen style and display delay. If a name occurs twice in one sampled frame, the strip keeps both boxes and omits the ambiguous path for that name in the scene. For a handoff, check whether both holders draw the item. For distinct items give each its own name.

Clip seeks are approximate. Automatic subtitle positioning can change on export. For transitions, interpolation, film-wide layers, real sound and continuous motion, use the [export checks](workflows.md#technical-verification-and-handoff) appropriate to the question. To extract one verified export frame use `frames story.md --scene crossing --at @flight.end --timing-from film.mp4` with the matching report. A strip with production labels can reveal the answer to a blind reader. Follow [reading and media permissions](workflows.md#read-the-cut-as-text).

## Schedule events

An event gives an interval a local name. Each ordinary scene owns its list. In the example, change the flight once in a scene and its receipt moves with it. To hear a local accent on arrival, remove the film's `audio: false`, put an authorized `bell.wav` beside the script and add the `sfx` line to that scene. Keep the example's `events` line or replace it as a whole.

```text
events: [{"id":"flight","at":1,"duration":1.6},{"id":"receipt","at":"@flight.end","duration":0.6}]
sfx: [{"at":"@flight.end","file":"bell.wav","gain":-4}]
```

Here contact falls at 2.6 scene seconds. At 24 fps the first frame at or after contact is frame 63. Set the flight duration to 1.2 and contact, receipt and the bell move to 2.2 seconds. The sound can start between frames. In the film add the scene's start, accounting for any transition overlap. For values such as the receiver position, read [shared data](reference.md#one-scenario) through `window.screencast.data` in each page. Event fields are local to a scene and do not expand `{{name}}`.

- Use a unique lowercase `id` beginning with a letter, then letters, digits or hyphens. Avoid collisions with narration moments and capture marks. References can point forward but cannot form a cycle.
- Set `at` to numeric playback seconds, a beat such as `"b2"`, a narration moment or another event such as `"@flight"`. Append `.end` to use the end, and a signed offset in seconds if needed, e.g. `"b2.end-0.15"`. If both `part` and `part-2` exist, write `"@part - 2"` for subtraction and `"@part-2+0"` for the exact ID. Resolved event and caption times must lie in 0–600 seconds.
- Choose a positive `duration` for a timed state or `file` for a local WAV. A state alone draws nothing. A WAV without a speaker is an accent. Choose a scene `sfx` for a sound that follows a named event and needs no ID of its own. Its `@name` refers to an event. Film-level `sfx` uses seconds or music beats. Other fields retain [their own anchor rules](../skills/agentic-screencast/references/overlay.md).
- The scene can grow to include events, captions and named accents. Leave room after a result with `duration` or after speech with `tail`. For scenes with events, percentage cues use the frame-rounded content span before extra overlay holds and music alignment. A slowdown is placed before its own effect on the clip length. A numeric event stays at its playback second when the source slows. Check both the intended source action and the event after a speed change.

## Overlap voices

Keep a single narrator in ordinary paragraphs. For independent local takes use one event per recording. This scene fragment uses two distinct files at the same instant and one subtitle. It needs at least 0.8 seconds of usable sound in each file. Set film `captions: {"style":"subtitle","everywhere":true,"srt":true}` to show and export text. Keep audio enabled. Record the source and permission for each sound in `assets/CREDITS.md` or `CREDITS.md` beside the scenario.

```text
events: [{"id":"left","at":1,"speaker":"Ada","file":"left.wav","from":0.1,"length":0.7,"fadeOut":0.08,"text":"Here","caption":{"group":"answer","end":"@right.end+0.2"}},{"id":"right","at":"@left","speaker":"Kim","file":"right.wav","length":0.8,"gain":-3,"text":"Here","caption":{"group":"answer"}}]
```

The event takes its duration from the selected sound. `from` selects the starting second (0–3600), `length` selects 0.02–600 seconds and `fadeOut` covers the last 0–30 seconds within that excerpt. Silence, empty excerpts and trims past the end fail. `gain` adjusts the mix level by −30 to +12 dB. Voice events lower music and accents while preserving simultaneous lines. For deliberate masking, `duck: 0` on a separate `sfx` keeps that sound from dipping. Check intelligibility independently.

`speaker` labels a voice. The tool uses the supplied WAV as is for the words. It neither selects a synthesis voice from that label nor checks a transcript against the recording. Event-only dialogue works with a stub header and audio enabled. Leave `--narration` unset for that case. `spoken` verifies narration beats, and `silent` removes the audio stream. Use [the voice guide](../skills/agentic-screencast/references/voice.md) for synthesized beats, private diagnostics and retry permissions.

By default `text` supplies a caption. Use `caption: false` inside the event to suppress it while keeping the sound and production text. A string replaces the subtitle. An object can override `text`, `start` and `end`. Members of one `group` share the earliest start and latest end unless overridden. Define a shared override once. Conflicting overrides fail. Identical lines display once, different lines join in list order. Supply explicit text with `\n` for a line break. The first member carries the resolved caption. Check the script, strip, exported subtitles and actual reading interval separately.

## Choose the clock

On an authored `<html data-sc-page>`, define `window.renderAt = (t, timeline) => { … }`. The renderer supplies scene seconds and an `AuthoredPageTimeline` (see `dist/page.d.ts` in the installed package). Derive the entire picture from the given time. Clear or repaint the canvas and set every changing property each time. A seek may be the first call, or follow a later one. Avoid counters, wall time and random draws.

- `timeline.events` lists resolved intervals. `active(t)` returns all events with `start <= t < end`. `moment("flight")` gives the bounds of an event or named speech moment. Use bare names in page methods. `progress(t, "flight")` clamps the interval to 0–1. A second endpoint uses its start.
- `phase(t, phases)` selects an ordered state and computes its source clock without touching the document. Start at zero and increase strictly. A phase with `rate: 0` freezes `instant.source`. Use that time to replay the data and continue passing `t` to independent actions. Use [direct](directed-scenes.md#shared-scene-time) for page bindings, linked listings and visibility checks. A [capture mark](directed-scenes.md#compare-takes-by-event) belongs to its own take.
- In a source preview, narration is estimated except for available local `recorded` beats in scenes with events. Event files supply their own measured lengths. Recheck timing with the real recordings. A local validation failure can stop a build before synthesis. Some conflicts depend on the length returned by a voice provider. Check [permissions and potential charges](workflows.md#voice-and-permissions).

## Move one object

Choose a shared parent for both contacts. In HTML put the positioned elements at the parent's origin. In Canvas draw in the same layer. A placement maps its local `pivot` to parent `x,y`. Define `anchors` in local units. `anchor` accounts for scale, mirror, shear and clockwise rotation in radians.

```js
function parcelAt(t, timeline, destinationX) {
  const dock = {x: 90, y: 130, anchors: {edge: {x: 20, y: 0}}};
  const pickup = timeline.anchor(dock, "edge");
  const delivery = time => ({x: destinationX, y: 140 + 3 * Math.sin(time)});
  return timeline.transfer(t, "flight", pickup, delivery, {arc: 36, ease: "smooth"});
}
```

Draw the returned position **once**. Before launch the owner is `from`. During `flight`, motion joins the two contacts sampled at departure and arrival. Starting at the end, the owner is `to` and follows the recipient. A moving endpoint is a function of its argument, even when that time differs from the current frame. For multiple legs use `path(t, keys)` with increasing `{at,x,y}` points, optionally `arc` and `ease` on the arriving point. A positive arc rises above the line. Outside the path the end poses hold.

| Material | Paint | Observe |
| --- | --- | --- |
| HTML | `timeline.place(node, placement)` replaces transform, opacity and clip on an already laid-out element. Use a local SVG path string for `mask`. | Mark the element with `data-sc-object`. Read dimensions before applying a scale. See [route.html](../example/staging/route.html). |
| Canvas | `timeline.layer(ctx, placement, paint)` saves and restores the transform, opacity and clip. Masks also accept `Path2D`. | Call `track` inside the layer. See [crossing.html](../example/staging/crossing.html). |
| Geometry only | `anchor(placement, pointOrName)` and `bounds(placement, rect)` use the same transform. | Bounds are axis-aligned before clipping. Transform through each parent separately. |

## Reuse the drawing

Keep a library of named sprite descriptions in a shared page module. For a loaded image `sheet`, a pose might be `{image:sheet, crop:[0,0,160,200], pivot:{x:80,y:190}, anchors:{tip:{x:136,y:70}}}`. Measure from the crop's top left, including transparent margins. Use `const p = timeline.pose(sprite, {x:300,y:400,mirror:true})`, then `timeline.draw(ctx,p)` and `timeline.anchor(p,"tip")`. Place a foreground rim after the object or clip it with a local mask until the opening clears. The author chooses the artwork, layer order and which parts can move independently.

| Need | Method on the timeline | Control |
| --- | --- | --- |
| Breathing, anticipation and follow-through | `act(t, p, {breath:2, pace:1, reactions:[{during:"receipt",kind:"nod",lead:0.1,settle:0.2}]})` | Use the resulting pose for contacts too. Choose `jump`, `shake`, `flinch` or `nod`. Set amplitude with `amount` (radians for a nod), shift breathing with `offset`, or set `energy:0` to hold the base pose. |
| Gaze and blink | `eyes(t, {look:{x:3,y:-1}, during:"flight", blinks:[0.4]})` | Apply the offsets and `closed` fraction to separate eye shapes. Set `closed` manually or pass `false` for neutral eyes. |
| Mouth on one voice | `mouth(t,"left")` | Draw the opening from the selected event's normalized amplitude at 50 Hz. Pass a third value from 0 to 1 to override. This measures level only. Supply shapes and phonetic corrections yourself. |
| Delayed movement | `inertia(t, pointAtTime, 0.12, 1)` | Provide a seekable function. The part settles two lag intervals after a stop. Zero lag or amount follows the original point. |
| Camera and depth | `camera(t, keys, canvas, depth)` returns a placement. Keys are increasing `[second, centreX, centreY, zoom]` with fractional centres and positive zoom. | Share the same keys across layers. Depth 1 follows the camera, a fraction gives parallax and 0 keeps titles fixed relative to that camera. Keep the outer scene camera still with `zoom: 1` and `spotFrom: none` when the page owns framing. |
| Follow a subject | `followSubject(points, {from, to})` gives camera keys from observations `{t,x,y,w,h}`. | Use fractional centres and extents and a common timebase. Adjust `fill` and `maxZoom`. An empty interval of observations gives a wide view. |
| Light | `light(ctx, {x:300,y:120,radius:100,color:"#ffd780",opacity:0.4})` | Paint in layer order. On HTML pass a dedicated element, as the helper sets its background and opacity. |

## Use the same timing outside the film

For a separate drawing tool, install the package locally. In Node.js use the compiler to resolve the same scenario. In the example the page with ID `crossing` declares events.

```js
import { parseSource, visualScript } from "agentic-screencast/compiler";
import { createPageTimeline } from "agentic-screencast/page";

const path = "story.md";
const script = await visualScript(path, parseSource(path));
const timing = script.scenes.find(scene => scene.id === "crossing")?.timeline;
if (!timing) throw Error("Choose an ordinary scene with events");
const timeline = createPageTimeline(timing);
console.log(timeline.moment("flight"), timeline.active(1.5));
```

Pass only the scene's `timeline` data to a separate browser drawing, keeping paths and the full report private. It can still contain words and voice levels. For a standalone clock you can also call `createPageTimeline(duration, resolveMoment, events)` with already resolved seconds. Use the package's `AuthoredPageTimeline` and `PageTiming` types with DOM declarations enabled. In an ordinary Screencast page the clock is injected for you. The [atlas](atlas.md#operation-and-capture-routes) lists public imports. The compiler exposes `sceneSchema()` for parsed scenes, `eventSchema` for one event and `motionSchema()` for directed material. Always parse the actual script to check references and supplied files.
