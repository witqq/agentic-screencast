# Tools and examples atlas

Generated from the provider registries, accepted field lists and source examples. Use the fields and media references below to design a scene.

Choose staging with [directing](directing.md) and [combinations](combinations.md), then use this atlas to inspect the implementation. For complete parameter semantics use the listed schema/help route. A technique list is not a recipe quota.

## Material kinds

| Kind | Purpose | Required material | API |
| --- | --- | --- | --- |
| `slides.passage` | a still page of text from the first frame, with an optional heading and uncropped local illustration | body | `references/slides.md` |
| `slides.chapter` | animated opening or chapter with a clear headline and one explanatory sentence | title, body | `references/slides.md` |
| `slides.compare` | a comparison in two columns: without and with, «Title (bad\|good\|plain) :: text \| item» | left, right | `references/slides.md` |
| `slides.chain` | a chain of nodes joined by arrows, with a line about what goes back | nodes | `references/slides.md` |
| `slides.number` | a large number with its label; several side by side, tags below | values or value | `references/slides.md` |
| `slides.quote` | a verbatim quote of a real answer, in parts «label :: text» | parts | `references/slides.md` |
| `slides.hero` | opening statement: a headline that rises word by word over a live background, optional picture behind it; fill pours a picture into the letters of the headline | title | `references/slides.md` |
| `slides.steps` | numbered steps that light up one by one with the narration: «Title :: text \| …» | items | `references/slides.md` |
| `slides.features` | a grid of two to six capabilities with icons that flip in one by one: «🚀 Title :: text \| …» | items | `references/slides.md` |
| `slides.timeline` | milestones along a line that draws itself: «2024 :: text \| …» | items | `references/slides.md` |
| `slides.counter` | figures that roll up like an odometer, a ring for percentages: «1200+ :: label \| 98% :: label» | values or value | `references/slides.md` |
| `slides.beforeafter` | two states of an interface in one frame: before on the left, after on the right, and a divider that travels across | image, after | `references/slides.md` |
| `slides.perspective` | a screenshot on a screen in perspective, drawn with WebGL: the camera orbits it, a glint crosses it, a reflection lies below | image | `references/slides.md` |
| `slides.parallax` | a screenshot that comes apart into panels at different depths: «x y w h @ depth \| …», the near ones move more | image, panels | `references/slides.md` |
| `slides.chart` | a bar or line chart drawn from a CSV «label,value» beside the scenario: bars grow, a line draws itself, the peak lights up; type: race runs a bar chart race over the periods of a CSV «name,2020,2021,…» | data | `references/slides.md` |
| `slides.code` | code that types itself with syntax colours; from the scenario (code) or a file (file, lines), highlight lines | code or file | `references/slides.md` |
| `slides.photo` | a picture with a slow push-in towards a point (Ken Burns) and an optional caption | image | `references/slides.md` |
| `slides.shot` | a screenshot inside a browser or phone frame that floats in 3D; a tall screenshot scrolls | image | `references/slides.md` |
| `slides.marquee` | an endless strip of logos or short labels that runs sideways, one row or two in opposite directions: «🟣 Notes \| 🟢 Photos \| …» — "many use it and the list goes on" | items | `references/slides.md` |
| `slides.stack` | a deck of cards: the top one flies off on each beat and the deck springs forward: «Title :: text \| …» — one at a time, the rest waiting | items | `references/slides.md` |
| `slides.orbit` | icons circling the product on one or two orbits around the centre (kicker and title in the middle): «🟣 Notes \| 🟢 Photos \| …» — integrations, an ecosystem | items | `references/slides.md` |
| `slides.chat` | a conversation that writes itself: bubbles pop in turn, before each answer the assistant shows «Thinking…» with a sheen running over it and skeleton bars: «you :: question \| bot :: answer \| …» | items | `references/slides.md` |
| `slides.carousel` | cards standing in a real 3D ring that turns to bring the next card forward on each beat: «🚀 Title :: text \| …» — a whole set with no start or end | items | `references/slides.md` |
| `slides.globe` | a WebGL globe of dots that turns; from the first city arcs fly to the others in turn and ping where they land: «Berlin :: 52.5 13.4 \| Tokyo :: 35.7 139.7 \| …» (latitude longitude) | items | `references/slides.md` |
| `slides.wall` | a wall of screenshots tilted in 3D, its columns sliding past each other with the title over it: «images: a.png \| b.png \| c.png \| …» — the product is big, there are many screens | images | `references/slides.md` |
| `slides.cloud` | labels or icons on a turning sphere, near ones large and bright, far ones small and dim: «🟣 Notes \| 🟢 Photos \| …» — everything revolves around the product, in depth | items | `references/slides.md` |
| `slides.shell` | a terminal that works: commands type themselves after a prompt, a spinner turns, output appears line by line: «$ npm test :: ✔ 302 passed \| …» — a developer product doing real work | items | `references/slides.md` |
| `slides.layers` | an exploded view of a screenshot: its panels («x y w h @ depth \| …») lift off in 3D, the camera tilts round the stack, and they settle back flat by the end | image, panels | `references/slides.md` |
| `slides.bento` | a bento grid: cells of different sizes, the first one large and the last ones wide so the grid closes, each tilting in from depth: «🚀 Title :: text \| …» — what matters most gets the most room | items | `references/slides.md` |
| `slides.card` | a trailer card: one to three words across the whole frame that slam in with a flash, a shake, a sheen over metal letters and rising sparks | title | `references/slides.md` |
| `slides.titlecard` | the film's title: spaced capitals in the theme's accent with a metal sheen, a line above (kicker), a date below (body), a flare across the frame; « / » breaks the title into lines | title | `references/slides.md` |
| `slides.outro` | closing card: headline, one line, a call to action and an address; with image, a short line over the frame of the result | title | `references/slides.md` |
| `page` | a finished page: a saved interface snapshot or any self-contained HTML, whose own animations run on the scene's clock | page | `references/video.md` |
| `video` | a finished video file instead of a drawn page: a live take, a screen recording or a supplied clip | file | `references/video.md` |
| `report` | a page built by agentic-report from Markdown; composition/object/cue actions bind bN anchors to measured narration, a composition target fits its overview and automatic close-ups outside the caption lane, and other blocks use data-review-target or section id | report | `references/video.md` |

For a directed shot use `motion.reveal`, `motion.transformation`, `motion.assembly`, `motion.proof`, `motion.mechanism`, `motion.contrast`. The [motion reference](cinematic.md) explains which cues apply to HTML and which need a recording.

## Effect families

| Family | Actual accepted names | API and combinations |
| --- | --- | --- |
| Entrances | `rise`, `word`, `left`, `right`, `pop`, `wipe`, `track`, `line`, `tilt`, `zoom`, `fade`, `spin`, `fly`, `swing`, `jolt`, `flip3d`, `tilt3d`, `mask`, `bounce`, `fan` | enter:; references/slides.md — grouped reveal, then reading |
| Kinetic titles | `rise`, `spin`, `fly`, `slide`, `zoom`, `bounce`, `glitch`, `beat`, `aurora`, `sparkle`, `swarm`, `drop`, `wave`, `split`, `flip`, `blur`, `swirl`, `flap`, `arc` | text: or overlay.titles.style; references/text.md — claim emphasis with a result |
| Backgrounds | `grid`, `aurora`, `waves`, `particles`, `bokeh`, `rays`, `lamp`, `meteors`, `flicker`, `beams`, `warp`, `vortex`, `none` | background:; references/slides.md — subordinate atmosphere |
| Slide camera | `drift`, `push`, `still`, `dolly`, `pan`, `orbit3d`, `handheld` | move:; Scene fields — supported fields differ by kind |
| Idle motion | `wiggle`, `float`, `jitter`, `pulse` | alive:; references/slides.md — keep it subordinate during reading |
| Entrance curves | `standard`, `emphasized`, `expressive`, `spring`, `bouncy` | ease:; references/slides.md — coordinate groups |
| Group order | `start`, `center`, `edges`, `random` | wave:; references/slides.md — related objects arrive together |
| Transitions | `whip`, `zoom`, `wipe`, `cube`, `flip`, `glitch`, `dip`, `push`, `melt`, `leak`, `clock`, `curl`, `tiles`, `blur`, `mask`, `dots`, `pixelate`, `morph`, `cut` | transition:; references/transitions.md — shared object, direction or deliberate change of topic |

## Overlay families

All overlays share scene time. Targets on pages follow material geometry; frame text is drawn at output size. A real capture is evidence; actions on a saved page are reconstruction. See `references/overlay.md` for numeric limits, anchors and compatibility.

| Family | Recognized keys (constraints in help) | API |
| --- | --- | --- |
| `pointer` | `at`, `x`, `y`, `click`, `magnet`, `drag` | `references/overlay.md` |
| `cards` | `at`, `title`, `body`, `position`, `hold`, `reveal`, `motion`, `from`, `enter`, `exit` | `references/overlay.md` |
| `camera` | `at`, `hold`, `target`, `area`, `scale`, `move`, `return`, `keep`, `shape`, `blur`, `desaturate`, `ring`, `dim`, `pan`, `follow`, `style` | `references/overlay.md` |
| `titles` | `at`, `text`, `style`, `position`, `hold` | `references/overlay.md` |
| `lower` | `at`, `title`, `subtitle`, `side`, `reveal`, `hold` | `references/overlay.md` |
| `callouts` | `at`, `text`, `target`, `area`, `point`, `side`, `hold` | `references/overlay.md` |
| `stickers` | `at`, `emoji`, `image`, `text`, `target`, `area`, `point`, `size`, `motion`, `rotate`, `hold` | `references/overlay.md` |
| `marks` | `at`, `kind`, `target`, `area`, `point`, `from`, `draw`, `color`, `hold` | `references/overlay.md` |
| `glints` | `at`, `target`, `area`, `hold` | `references/overlay.md` |
| `bursts` | `at`, `kind`, `target`, `area`, `point`, `seed`, `count`, `hold` | `references/overlay.md` |
| `loupe` | `at`, `target`, `area`, `point`, `scale`, `size`, `hold`, `place` | `references/overlay.md` |
| `boops` | `at`, `target`, `kind`, `hold` | `references/overlay.md` |
| `pings` | `at`, `target`, `area`, `point`, `hold` | `references/overlay.md` |
| `toasts` | `at`, `title`, `body`, `icon`, `hold` | `references/overlay.md` |
| `ease` | named curve | `references/overlay.md` |
| `actions` | `at`, `target`, `kind`, `class`, `order`, `glide`, `kinetic`, `style` | `references/overlay.md` |
| `torch` | `at`, `hold`, `size` | `references/overlay.md` |
| `thinking` | `at`, `hold`, `text`, `lines`, `target`, `area`, `point` | `references/overlay.md` |

## Scene fields

| Field | Accepted authoring form |
| --- | --- |
| `events` | [{"id":"arrive","at":1,"duration":0.4},{"id":"reply","at":"@arrive.end","file":"reply.wav","speaker":"Ada","text":"Yes"}] or {{takes: cast.json}} (regular scenes, see docs/staging.md) |
| `state` | page state passed to window.screencast.state at load time |
| `title` | text |
| `kicker` | text over the title |
| `body` | text |
| `note` | a line under the slide (compare, chain, quote) or the source of its figures (number, counter, chart); other kinds refuse it |
| `cta` | button text |
| `url` | text |
| `items` | Title :: text \| Title :: text \| …  (features: 🚀 Title :: text) |
| `values` | 1,240 :: label \| 98% :: label |
| `value` | 300 · label |
| `tags` | a \| b \| c |
| `left` | Heading :: item \| item |
| `right` | Heading :: item \| item |
| `nodes` | A \| B (acc) \| C (bad) |
| `back` | text of the return arrow |
| `parts` | Label :: quoted text \| … |
| `at` | moments of the items in order: b2 b3+0.5 4.2s 60% |
| `image` | picture.png (beside the scenario) |
| `after` | picture.png — the «after» state |
| `labels` | Before \| After |
| `split` | 0.8 0.2 — divider from, to |
| `panels` | x y w h @ depth \| … (fractions; depth 1 nearest) |
| `point` | x y (fractions) |
| `push` | 1 1.16 — scale from, to |
| `device` | browser [url] \| phone \| frame |
| `data` | file.csv (label,value per line) |
| `type` | bar \| line \| race (a bar chart race over a CSV «name,period,period,…») |
| `peak` | max \| a row number \| a label |
| `code` | \| then the lines (or file:) |
| `file` | path (code: snippet.ts; video: take.webm) |
| `lines` | 3-14 |
| `highlight` | 5 7-8 |
| `cps` | characters per second, 5–400 (default: typing fits the scene) |
| `name` | tab name (code) or window title (shell) |
| `rows` | 1 \| 2 — rows of a marquee, the second one running the other way |
| `move` | drift \| push \| still \| dolly \| pan \| orbit3d \| handheld |
| `count` | on \| off |
| `background` | grid \| aurora \| waves \| particles \| bokeh \| rays \| lamp \| meteors \| flicker \| beams \| warp \| vortex \| none |
| `text` | kinetic style of the title [and the body]: fly flap … |
| `enter` | how items enter: rise \| left \| pop \| flip3d \| jolt \| tilt3d \| mask \| bounce \| … |
| `alive` | wiggle \| float \| jitter \| pulse — the items' motion after they enter |
| `glow` | border — a light runs round the cards' borders |
| `ease` | standard \| emphasized \| expressive \| spring \| bouncy — the curve of every entrance |
| `wave` | start \| center \| edges \| random — the order items come in |
| `stagger` | seconds between items, 0.03–1.5 |
| `pace` | calm \| brisk \| snap — the scene's tempo: entrances take 1.4×, 0.7× or 0.45× their time |
| `swap` | slide \| morph — how a {a\|b} word in the title changes: rises (default) or flows like a liquid |
| `fill` | picture.png — poured into the letters of the title, drifting inside them |
| `images` | a.png \| b.png \| c.png \| … — three or more screenshots for the wall |
| `map` | globe \| flat — a turning globe (default) or a flat map of dots with the same arcs |
| `spark` | 1 3 2 5 \| 4 3 5 — a small line under each counter value, one series per value |
| `label` | text |
| `report` | page.md — rebuilt by agentic-report; composition cues use measured bN narration anchors; a composition target fits the complete stage with room for captions (docs/reference.md) |
| `page` | pages/app.html |
| `pageVertical` | pages/app.vertical.html — replaces page in a vertical build (pageVertical.en for English) |
| `target` | CSS selector the scene frames |
| `mustRead` | CSS selector that must be readable |
| `focusRoot` | CSS selector for @focus and @hold targets; matches one element and defaults to the camera target |
| `focus` | CSS selector @ anchor \| … |
| `zoom` | scale, e.g. 1.2 |
| `spotFrom` | when the spot starts, or none for an unobstructed view |
| `freezeAt` | playback seconds after edits, or @mark with an optional offset in recording seconds |
| `speed` | [{"from":1,"to":2.5,"rate":0.5,"ramp":0.3,"interpolate":true},{"at":4,"hold":2}] — clip seconds or @marks  (references/overlay.md); on slides.marquee, points a second, 20–600 |
| `autoZoom` | true \| {"scale":1.8,"hold":1.2,"size":0.36,"follow":"cursor"}; portrait conversion establishes the full capture before entering the focus path |
| `from` | clip second or @mark where the piece starts |
| `to` | clip second or @mark where the piece ends |
| `fit` | contain (default: the whole clip, bars of the theme's letterbox colour) or cover [x y]: fill the frame, keep the point x y (shares of the clip, 0.5 0.5 = centre) |
| `tail` | seconds after the speech |
| `overlay` | {"cards":[…],"camera":[…],"titles":[…],…}; at is seconds, b2+0.5, b3.end or 40%  (references/overlay.md) |
| `duration` | seconds (a silent scene needs it) |
| `part` | name of the part the scene starts |
| `transition` | kind [seconds], cut, dip [seconds] [colour], push\|whip [seconds] [left\|right\|up\|down], or {"kind","duration","sound","snap","element","color","direction","at"} |
| `fade` | none, seconds, or {"in":…,"out":…}: the fades at the scene's edges (default about 0.3 s each) |
| `align` | top \| center \| bottom \| fill: where a slide's content stands by height (references/slides.md) |
| `speechAt` | seconds from the scene's start where the narration begins (a hit first, the voice after it) |
| `captions` | bottom \| top \| middle \| auto: where this scene's subtitles stand, over captions.position  (references/text.md) |
| `flash` | anchors «b2 \| 1.5s \| m16» or [{"at","length","strength"}]: the frame lights up in the theme's flash colour and dies out  (references/overlay.md) |
| `shake` | anchors «b2 \| 1.5s \| m16» or [{"at","length","strength"}]: the frame jolts and settles  (references/overlay.md) |
| `rgb` | anchors «b2 \| 1.5s \| m16» or [{"at","length","strength"}]: the colour channels split and come back together  (references/overlay.md) |
| `music` | stop [anchor] or {"file","at","from","level","duck","fadeIn","fadeOut"}: a new bed or a music stop from this scene  (references/sound.md) |
| `sfx` | [{"at":"b2","file":"click.wav","gain":-6,"from":0.2,"length":1,"fadeOut":0.2,"duck":12,"duckAll":false}]  Scene seconds, bN or @event.end+0.1 (references/sound.md) |
| `spotlight` | selector @ b2 [.. b2.end] \| … or JSON with area, card, slow, scale (1: no push-in), ring, dim  (references/overlay.md) |
| `theme` | name or {"preset":name,"scheme":"light\|dark","--var":value} |
| `stills` | b2+0.3 :: what to check \| 80% \| @done |

## Film fields

| Field | Authoring form |
| --- | --- |
| `page` | default HTML file for page scenes |
| `data` | mapping shared by prose and page scripts |
| `genre` | optional motion starter family |
| `direction` | motion profile |
| `effects` | true or false for motion scenes |
| `sound` | motion music and accents, or false |
| `voice` | {"engine":"stub\|say\|recorded\|…","name":…,"cps":15} |
| `tail` | seconds after each scene's speech |
| `providers` | {"name":"./provider.js"} |
| `frame` | {"width":1920,"height":1080,"fps":30,"scale":1} |
| `encode` | {"crf":18,"preset":"medium","pix":"yuv420p","audio":"192k"} |
| `theme` | name or {"preset":name,"--var":value} |
| `scheme` | light \| dark — the scheme of every named theme in the film (default: each theme's own) |
| `pronounce` | ru-latin \| ru-abbr \| scenario-relative JSON file \| {"say":{"CanvasStage":"канвас стейдж"}} |
| `lang` | ru \| en \| … |
| `captions` | {"style":"bar\|subtitle\|karaoke\|none","everywhere":true,"srt":true,"size":1.25,"look":"outline\|plate","position":"bottom\|top\|middle\|auto"} |
| `pip` | {"file":"me.mp4","corner":…,"size":…,"from":…,"to":…} |
| `progress` | {"position":"top\|bottom","parts":true,"label":"edge\|zone"} |
| `music` | {"file":"bed.mp3","level":…,"duck":…,"bpm":…,"offset":…} |
| `sfx` | [{"at":"12.5s"\|"m16","file":"hit.wav"}] |
| `loudness` | LUFS target, -30…-8 |
| `audio` | false — the film without a sound track |
| `flow` | auto — every seam without its own transition gets a connected one |
| `motionBlur` | true \| {"samples":6,"shutter":0.5} |
| `format` | landscape \| vertical \| square |
| `zone` | platform (default: the feed's buttons kept clear, Reels, Shorts, TikTok) \| plain (watched outside a feed: even margins) |
| `look` | name or {"grade","grain","vignette","bars"} |
| `emoji` | {"dir":"emoji"} |

## Complete scenario and template index

These are buildable sources, not prescribed stories. The atlas previews use illustrative fixture material; replace it with inspected evidence in a real film. Report mechanisms need a compiler exposing composition/object/cue.

- [example/agent-video.md](../example/agent-video.md)
- [example/architecture-walkthrough/story.md](../example/architecture-walkthrough/story.md)
- [example/directed-code-execution/story.md](../example/directed-code-execution/story.md)
- [example/directed-compositions/change-event.md](../example/directed-compositions/change-event.md)
- [example/directed-compositions/first-edit.md](../example/directed-compositions/first-edit.md)
- [example/directed-compositions/theme-color.md](../example/directed-compositions/theme-color.md)
- [example/idea-video.md](../example/idea-video.md)
- [example/interface-overview/story.md](../example/interface-overview/story.md)
- [example/kinetic-video.md](../example/kinetic-video.md)
- [example/motion/kinetic-typography.md](../example/motion/kinetic-typography.md)
- [example/motion/masked-reveal.md](../example/motion/masked-reveal.md)
- [example/motion/mechanism-data.md](../example/motion/mechanism-data.md)
- [example/motion/transformation-continuity.md](../example/motion/transformation-continuity.md)
- [example/motion/vertical-reel.md](../example/motion/vertical-reel.md)
- [example/staging/filmed.md](../example/staging/filmed.md)
- [example/staging/reading.md](../example/staging/reading.md)
- [example/staging/story.md](../example/staging/story.md)
- [example/story.md](../example/story.md)
- [example/storytelling/reading-time.md](../example/storytelling/reading-time.md)
- [example/storytelling/story.md](../example/storytelling/story.md)
- [example/technical-views/cycle-story.md](../example/technical-views/cycle-story.md)
- [example/technical-views/decision-story.md](../example/technical-views/decision-story.md)
- [example/technical-views/dispatch-story.md](../example/technical-views/dispatch-story.md)
- [example/technical-views/guided-story.md](../example/technical-views/guided-story.md)
- [example/technical-views/interface-boundary-story.md](../example/technical-views/interface-boundary-story.md)
- [example/technical-views/lifecycle-story.md](../example/technical-views/lifecycle-story.md)
- [example/technical-views/light/story.md](../example/technical-views/light/story.md)
- [example/technical-views/light/take.md](../example/technical-views/light/take.md)
- [example/technical-views/policy-story.md](../example/technical-views/policy-story.md)
- [templates/explainer.md](../templates/explainer.md)
- [templates/pitch.md](../templates/pitch.md)
- [templates/product-demo.md](../templates/product-demo.md)
- [templates/reel.md](../templates/reel.md)
- [templates/release.md](../templates/release.md)
- [templates/trailer.md](../templates/trailer.md)

## Operation and capture routes

Choose by [task and material](knowledge.md). Run `agentic-screencast <operation> --help` for options on `review`, `build`, `record`, `snapshot`, `animatic`, `new`, `web`, `frames`, `sheet`, `theme`, `voices`.

Use [source frames and scene events](staging.md) to inspect changes before encoding. For a real browser action see [live capture](../example/live-capture.mjs).

Import from the listed module. The root `agentic-screencast` also exposes the capture API. See the corresponding `dist/*.d.ts` files for types.

| Module | Runtime exports |
| --- | --- |
| `agentic-screencast/capture` | `capturePage`, `observeSubject`, `recordTake`, `trimBlankStart` |
| `agentic-screencast/diagnostics` | `checkCodePage`, `checkFrames`, `checkOrder`, `checkProvider`, `checkVoice`, `inspectTrack` |
| `agentic-screencast/compiler` | `audienceParagraphs`, `codeFragment`, `cueChanges`, `eventSchema`, `generateFrom`, `lint`, `locateFrame`, `motionSchema`, `parseSource`, `planTakes`, `preparedScenes`, `pronunciationSchema`, `readFragments`, `resolveReport`, `sceneSchema`, `speechPlan`, `storyboardPages`, `takeSheetSchema`, `toPitch`, `toScript`, `verifyDelivery`, `visualScript` |
| `agentic-screencast/footage` | `compose`, `followSubject`, `paintFrame`, `poseAt`, `readFrames` |
| `agentic-screencast/page` | `createPageTimeline`, `frameSubjects`, `projectRect`, `takePosition` |

On a page marked `data-sc-page`, `renderAt(t, timeline)` receives these members of `timeline` — `act`, `active`, `anchor`, `bounds`, `camera`, `direct`, `draw`, `duration`, `events`, `eyes`, `followSubject`, `frame`, `inertia`, `layer`, `light`, `moment`, `mouth`, `path`, `phase`, `place`, `pose`, `progress`, `project`, `sequence`, `take`, `track`, `transfer`.

## Preview and composition limits

The live atlas uses the same slide components and scene layer as rendering, with play, pause and seek. Previews are technique studies. They do not prove a real product works, demonstrate the final narration timing or approve a combination. Use the examples and their READMEs for real capture, Report, portrait framing and complete films.

Transitions need two scenes and some need a named shared element; the atlas provides buildable two-scene scenarios for every accepted kind, including cut and morph. Overlay actions need their target controls; loupe and camera need a meaningful target. Coordinate lead/support/ambient roles rather than disabling existing effects by genre.
