# Film craft: directing rules and counterexamples

Consult a rule when it helps you decide or repair something. Keep its condition with the advice. A counterexample explains one failure. Borrow a technique only when its purpose fits the viewer and the available evidence. For exact fields use the [field atlas](atlas.md). For alternative ways to develop a story see the [scenario playbook](scenario-playbook.md). Start from [the skill](../skills/agentic-screencast/SKILL.md) for a new assignment.

Use the authored scene, current build report and measured observations to apply checks in this guide.
Follow the [local review guidance](workflows.md#technical-verification-and-handoff) when inspecting rendered media.

## 1. Choose the form for the viewer

Start from what the audience already understands and what should change for them. A live take can carry an entire task. A story may rely on suspense or sound. A silent page film must make its decisive action legible without speech. [Choose a starting point](scenario-playbook.md#write-for-a-listener) from that purpose.

**Counter-example.** A sequence of disconnected showcases and generic before/after cards hides the process and replaces the working product with drawn inserts. Show observable behavior in live footage; use a directed mechanism, code scene or comparison to explain what the footage cannot expose, then reconnect it to the visible result. A poster is one possible opening, not a restriction on other drawn scenes. This guidance applies to films of working products; a pitch, idea explainer or trailer may use drawn material throughout.

## 2. Separate observed facts, proposed ideas and fiction

Ground a factual statement in the actual source, observation or calculation. Name uncertainty and speculative examples where they affect the conclusion. For fiction, invent freely within the premise and keep the story's own causes and consequences consistent.

Never pass a mockup off as a real run: a prototype, a drawn interface or an untested result is labelled as such in the frame itself.

**Counter-example.** Inventing a before/after claim such as "animation moved from demo code into the document" when the evidence only shows newly added playback changes the subject of the film. Describe the capability the inspected code actually implements.

## 3. Parts follow a meaningful order and preserve context

At a turn, decide what carries forward and what needs a new introduction. Before a conclusion, ask what the audience can already infer. Supply the missing comparison, reason or condition. A repeated image, a new heading or a connective alone cannot explain a jump. Let the next passage address a limitation or consequence of what came before. For alternatives see [the playbook](scenario-playbook.md#build-the-argument-before-the-shots).

**Counter-example.** Alternating capability demos, an admin panel and a diagnostic report by recording convenience obscures their relationship. Order them by the viewer's question and preserve a shared object or landmark.

## 4. Write connected narration before dividing it into beats

Write the whole explanation before assigning shots. Introduce the subject through a situation the listener can recognise. Drop announcements of what the narrator will discuss and questions that only introduce the next line. Allow a presenter, dialogue or first-person account when the work calls for it. Keep a natural phrase together when a split would interrupt its intonation. Preserve the reasoning when changing the pace. For existing footage, work from what actually happens.

**Counter-example.** Isolated labels such as "Trajectory", "Entry" and "Loop closed" do not form an explanation. Write connected narration before assigning its sentences to shots.

## 5. One text layer at a time

A bottom caption plate lives on overview and motion shots; a card lives only on a held frame with a highlight. They never appear together, and never more than two lines are on screen. Subtitles are different: they are the speech for viewers without sound and stay on, so a card must not be laid over them (rule 34). Reading time on a landscape screen is roughly fifteen characters per second plus a second to take the line in; a phone reads slower — see [the vertical-video guide](vertical-video.md), "Architecture and real interfaces on a phone".

**Counter-example.** A bottom caption and a side explanation card demand competing reading. Choose the explanation layer for the moment and keep speech subtitles clear.

## 6. A caption must not cover what it describes

Place the text away from the evidence. Compare the planned caption band with the target's position in each layout.
With `captions: auto`, name a flat but important control as a target in a rendered scene.
For a recording, specify the subject as a camera area when the shot focuses on it.
Automatic placement ranks bands from sampled detail and available subject bounds.
Read `captionPlaces` for the chosen band and compare it with the target in the intended crop.
Safe-zone warnings report out-of-bounds visible text in sampled browser scenes.
Check the source geometry separately for recordings and converted page crops.

**Counter-example.** A debug window over the animation hides the evidence. Move the window to a free region before recording and verify its placement in the app.

## 7. The camera explains where and how to look

Overview, push-in, freeze, highlight, slow motion and pull-out are a useful starting vocabulary. Also consider a dolly, orbit, pan, loupe or shared-object transition when it communicates the subject. Keep directions and visual identity coherent rather than restricting every film to the same moves. The push-in answers "where to look" right after an event; the freeze gives time to read a state that has just formed; a highlight isolates a subject with dimming or adds emphasis while keeping its relationships readable; slow motion is used where movement outruns the eye; the pull-out closes a part.

Zoom and pan inside the product where possible, so the frame shows a live editor rather than a cropped recording.

**Counter-example.** Static pieces with no emphasis make the viewer discover the subject unaided. Use a purposeful focus, camera move, freeze or slow motion where it reveals the relation, then settle for reading.

## 8. Freezing alone is not a rhythm

A film that only ever freezes becomes a slideshow of stills. Retiming (`speed`) is the second device, and it belongs in the scenario, not in a hand-run `ffmpeg` command outside it.

**Counter-example.** Repeated freezes with no change of pace turn action into a slideshow. Combine purposeful holds with retiming where slowing the actual movement helps perception.

## 9. Motion develops the explanation; holds give time to understand

A scene develops through visible actions, relations or discoveries. Use the existing slide, object and camera effects actively to make those changes tangible. After a change, keep the result still when the viewer needs to read, locate or compare it. A whole-interface opening is a purposeful hold. A static page beneath unrelated narration is the failure this lesson addresses; continuous ambient motion is not a substitute for explanation. The tool's slides provide an ambient layer (`references/slides.md`), but a scene may also deliberately settle.

**Counter-example.** An unchanged slide beneath unrelated narration does not demonstrate a mechanism. Develop its relevant state or relation. Frame differences of 56–62 dB PSNR at a 0.4 s interval indicate nearly identical pixels; 16–34 dB with ambient movement indicates pixel change, but neither measurement proves understanding.

## 10. The look is a named theme, not a pile of hand-set variables

One word in the header styles slides, captions and cards together. Hand-tuning a variable here and there produces a film whose parts disagree.

**Counter-example.** Captions from one palette and cards from another make the film incoherent; hardcoded dark text on a dark chapter can also destroy contrast. Use the named theme's tokens for each role.

## 11. Cover the inventory, not the convenient parts

For a coverage assignment, account for each required capability, including recovery and boundary conditions. A decision pitch may need just one representative task. Match the scope to the commission.

**Counter-example.** Showing only convenient presets can omit per-selection playback, single-behaviour playback, queue editing or failure reports. Map the complete capability inventory to shots or explicit exclusions.

## 12. Support capacity claims with a measured load

When a claim depends on capacity, show the workload, the relevant measurement and its conditions. Include units and a date for changing figures. A frame counter helps with rendering performance. If the evidence is missing, narrow the claim to the observed behaviour. To teach a single action with no performance claim, show the action and its result.

**Counter-example.** A smooth animation with a handful of objects cannot demonstrate performance at thousands. Show a measured workload or drop that claim.

## 13. The animation being filmed must itself be worth filming

Check motion during the interval that carries the action. Two frames half a second apart can reveal a stalled animation. Judge amplitude at viewing size, keep text upright and avoid obscuring important details. Hold steady for orientation, reading or a deliberate pause. Verify playback before recording.

**Counter-example.** A spring that settles in 0.5 s without visible overshoot can look inert; a slide whose show is never started does not animate. Endless 1.5° rotations read as jitter, a 180° turn makes text upside down, and a weak orbit makes small loops unreadable. Overlapping springs, chart columns crossing a title and intersecting orbit items obscure their subjects. Compare motion evidence with the intended separation and amplitude at the delivery size.

## 14. Verify by measurement, not impression

Use the build report to check the export duration, frame size and audio streams. Check the planned interval and the recorded observations for each claim about motion or readability. A motion probe can compare two frames 0.4–0.5 seconds apart in the intended interval. Check that orientation and reading holds keep a readable state. Match captions and card changes to their authored moments and verify overlap and numerical claims using the relevant evidence.

**Counter-example.** A promised spring that never moves or an unintentionally static slide can pass a scenario review. Check the measured interval and authored target where the action should happen. Use [the export timeline](workflows.md#read-the-cut-as-text) to locate movement and still intervals. A change in the frame alone cannot identify the moving subject.

## 15. Resolve only consequential unknowns

Take theme, length, narration mode, language, pace and depth from the request and existing decisions. Use a structured choice for consequential unresolved decisions when the owner is available. Follow the [selected production route](workflows.md) and obtain any required authorization.

**Counter-example.** Guessing narration mode, length, depth or look can produce the wrong film even when it renders correctly. Infer settled choices from the request and ask only about choices still open.

## 16. A caption must say what is on screen right now

A caption is not a slogan. It names the thing the viewer is looking at this second, in the words the
product itself uses, so that the frame and the line confirm each other.

**Counter-example.** Captions such as "the document does not change", "three tracks in one beat" or "the limit starts here" over unrelated tiles, a roadmap or a load grid have no visible referent. Write each caption from the actual frame.

## 17. Hold a moment inside a continuous action

When the viewer must return to the same action, hold the frame long enough to inspect it and resume in place. Use a camera cue only if locating a detail is difficult. Choose a separate still when the viewer needs a reference that can outlast the action.

**Counter-example.** Seven separate freeze scenes detach explanations from the actions they interpret and can leave seconds of exhausted footage standing still. Use speed holds and overlay.camera within the continuous shot.

## 18. Choose isolation or additive emphasis for the evidence

A highlight over busy footage can isolate a subject by dimming competing detail. Keep the subject
and the evidence needed to understand it readable. In diagrams and code, an outline, halo or
brackets can add emphasis while related objects and labels stay visible; use
[directed-scene attention guidance](directed-scenes.md) to choose the treatment.

**Counter-example.** An arbitrary neon ring decorates unrelated footage; a dark mask over a diagram hides the relations being explained. Tie the emphasis to the narrated subject and preserve the context the viewer needs.

## 19. Screen recording has its own frame budget — measure it

For visibly uneven motion in a capture, compare unique frames during actual movement with the source’s own redraw rate. Use `mpdecimate` with the FFmpeg binary bundled by `ffmpeg-static`. In a project with Screencast installed locally, print the executable path with `node -p "require('node:module').createRequire(require.resolve('agentic-screencast/package.json'))('ffmpeg-static')"`. In the canvas measurements below, fewer than roughly 60 distinct frames over five seconds of movement signalled a problem. Exclude intentional holds and discrete state changes from this heuristic.

The recorder is rarely the bottleneck; the page is. Measured on an Apple-silicon laptop with 3000
moving figures, 5 seconds, 1280×720: a headless take held the ceiling of 125 unique frames (25 per
second) whether the figures were DOM elements (page at 78 fps), a 2D canvas (43 fps) or WebGL
(65 fps). A visible Playwright window was worse, not better: Chrome throttles a window it considers
hidden, and even with the throttling switches off the DOM and canvas pages drew only 17–22 frames in
those 5 seconds (WebGL: the same 125). So count the page's own `requestAnimationFrame` calls during
the take next to the unique frames: if the page itself draws fewer than 25 per second while
recorded, the take cannot have more — lighten the shot (fewer figures moving at once, a smaller
viewport) or ask the product for a lighter render path. Recording the OS screen of a visible window
was not measured here.

Rule 20 — the technical traps of the assembly tools — concerns changing the renderer, not directing, and lives in [CONTRIBUTING.md](https://github.com/witqq/agentic-screencast/blob/main/CONTRIBUTING.md).

## 21. Keep continuity across a live task

When a task depends on previous state, record it continuously or reconnect the takes at the same state. Use marks to cut later. A visible change in time or location can justify a new take. Keep a control panel in view when it is what the viewer needs to learn.

If an application already exposes authorized capture controls, use them to avoid reloads and irrelevant chrome. One application-specific example follows. These methods belong to the example page.

```js
const steps = await page.evaluate(() => window.__showCapture.steps());
await page.evaluate(rect => window.__showCapture.frame(rect, { padding: 120, durationMs: 1400 }), area);
await page.evaluate(id => window.__showCapture.play(id), steps[2].id);
```

**Counter-example.** A URL-selected showcase loaded for each scene introduces reloads and blank frames. Open the application once and drive its showcases in place.

## 22. Time marks must come from the recording, not from the wall clock

When a script drives the page and writes down "scene two started at 12.3 s", that number is measured by the
script's own clock, which starts when the script decides — usually after the page has loaded. The video,
however, starts recording when the page is created. Cutting by the wrong zero shifts every scene, and the
film ends up describing one thing while showing another.

Take the zero from the moment the recording starts, or write a visible marker into the frame and find it in
the footage.

**Counter-example.** Cutting six seconds late because the script clock starts after loading puts a caption about tiles forming a ring over a roadmap. Align marks with the recording's actual zero.

## 23. When debug chrome is to be hidden, hide it AFTER it exists, and verify it is gone

Whether the debug chrome stays is the owner's choice (rule 26). When it is to go, a style rule injected
before the panels mount matches nothing: inject it after the application has drawn, then read the page
text back and fail the shoot if the panel names are still there. Either way no panel may lie over the
figures under discussion (rule 6).

**Counter-example.** A hide rule applied three seconds after load can still run before a debug panel mounts. Apply it after the panel exists and verify the panel no longer covers the subject.

## 24. A card arrives as an object, not as a sticker

Fading a card in leaves it looking pasted onto the footage. Give it `motion: "fly"` with the edge it comes
from: it enters from beyond the frame, overshoots, settles, and leaves the same way. Keep the card beside
the highlighted region, never on top of it; one text layer at a time is rule 5.

**Counter-example.** A card floating in an arbitrary corner has no relation to its subject, and competing cards and captions make reading ambiguous. Attach the card spatially to the held subject and use one explanation layer.

## 25. A video scene with speech is cut to the speech, not to the clip

If the decisive action in a `video` scene outlasts the narration, set a sufficient `duration` so the result remains visible. If the action needs an introduction, hold the first frame until the measured cue. With `autoZoom`, put the pause into the recorded take because it cannot be combined with `speed`.

When a short action finishes before the line explaining it, decide when it
should appear relative to the line. Typing can run with the words; a pointer move that needs
context can follow an introductory beat. For the latter, an initial `speed`
hold keeps the first clip frame until that beat ends, then releases the
recorded motion. Size the hold from the measured final voice and check the
hold interval and action after it against the scene timing. A scene using `autoZoom` cannot also
use `speed`: put the introductory pause into its recorded take instead.

**Counter-example.** A thirteen-second action cut to seven seconds because its narration ends early loses the animation's result. Set sufficient scene duration and verify that the action's end fits in the exported interval.

## 26. Requirements come from the owner, not from the agent's taste

Honour explicit requirements and the purpose of the assignment. Anticipate likely questions and make reversible choices when the evidence supports them. Treat your own assumptions as revisable. If a preference is uncertain, it cannot establish a defect. For a disputed requirement, return to its source.

**Counter-example.** Hiding a control panel without a requirement can remove a main product capability from the film. Follow the owner's actual requirements and keep the panel clear of the evidence.

## 27. Map the full scope when coverage is requested

For a complete review across surfaces, account for each required capability and where it appears (rule 11). Reuse an existing inventory. If omissions are hard to see, map each surface to a shot or explain its exclusion. For a focused demo, follow the one task that matters and omit the inventory exercise.

**Counter-example.** Covering eight showcases in one application while omitting the presentation application loses part of the subject. List all affected surfaces and map them to shots.

## 28. Keep a continuous take in one document

If a chapter must look continuous, group related states in one source document. Move between areas or slides in place to avoid visible reloads. If a navigation event is itself the point, show it. When the audience needs separate contexts, cut between them.

**Counter-example.** Three showcase documents in one chapter require three reloads. Put the chapter's material in one document and navigate it in place.

## 29. Fail the shoot on a page error

An animation that fails to compile does not look broken on video. It looks like a deliberate pause: the
shapes simply stand still, and the caption over them still promises movement. The failure is in the console,
where nobody watching a film will ever see it.

`recordTake` already fails a take on a page error; a shooting script of your own subscribes to page errors
and throws. It costs one line and catches the class of defect that no frame comparison finds.

**Counter-example.** Driving one property both by a step value and a numeric fade can prevent an animation from compiling. Static frames alone disguise this as a pause; fail the take on the page error and fix the conflict.

## 30. The tool's demo assets are not product footage

Fixtures carry a demo picture, a joke asset, a placeholder name. They are meant for developers looking at a
test document, and they read as sloppiness in a film meant for an audience. Build the film's document
without them, or replace them with something the product would really contain.

**Counter-example.** A fixture's joke photograph carried into a product pitch reads as careless product content. Replace fixture assets with appropriate material before capture.

## 31. Check captions against the actual moment

When a caption describes an action, check the state at that cue. Use the source, measured beat timing and target observations. If those leave a doubt, inspect the relevant frame. If it shows a different state, move the cue or correct the words (rule 16).

**Counter-example.** A caption about an image entering from beyond the slide edge is false if that image is absent from the current document. Check the corresponding observation and caption against the current scene.

## 32. Everything drawn wears the theme — and so does a live take

A theme is a contract: every colour, font, shadow, radius, padding and thickness the tool draws is a
token of it, each theme stores every token, and a part of a film can wear its own theme. A live take
bakes its cursor, clicks, key caps and highlight into its pixels, so it is recorded in the theme of
the scene that will show it (`recordTake({ theme })`), and `build --check` names a take recorded in another.

**Counter-example.** Hardcoded colors and sizes leave rings, progress bars and transitions in the base style inside a brand theme. Use theme tokens throughout, including live takes.

## 33. An attention tool shows the whole subject

A loupe that crops its subject, a round spotlight inscribed in the subject's rectangle and a push-in
that pushes the subject past the frame edge all point at the wrong thing. Choose the subject and the
scale so the whole subject stays in view; how the tool fits a lens, a circle and a push-in, and how it
reports what it had to lower, is in `references/text.md` and `references/overlay.md`.

**Counter-example.** A loupe that shows "day / 480 / last week" instead of "Orders today 12,480", or cuts the top off the named bar, omits its own evidence. Fit the complete target and use a push-in when the lens cannot hold it.

## 34. Nothing covers the line of speech

A loupe, a card or a title low in the frame is drawn over the subtitles as easily as over anything
else. The bottom band belongs to speech: bottom-anchored text stands above it, and the loupe keeps
above it when it fits.

**Counter-example.** A loupe growing into the subtitle band can hide speech for 4.5 s. Keep its final bounds above that band or choose another placement.

## 35. Two subtitle lines, measured in every language and format

Keep one recording for a natural phrase. Timed subtitles, karaoke and SRT divide the text within the beat. A static bar holds the entire scene caption at once. For a crowded bar, switch to timed subtitles or shorten the displayed wording and keep the spoken variant. SRT follows the displayed wording, so keep it faithful when it serves as a transcript.

Aim for two subtitle lines at the viewing size. A vertical line holds about a
quarter of a landscape one, and Cyrillic is wider than Latin: a chunk sized for landscape English can occupy
three or four lines in Russian portrait and overlap the slide. A `caption-lines`
warning names a sampled piece that occupied more than two lines. Compare the chosen
caption band and the subject separately to check overlap.

## 36. Frame-anchored text shares one step

Cards, lower thirds, titles and subtitles stand one step of the theme from the safe zone's edge, and
every plate has the same inner padding. Mixed measures read as carelessness long before anyone can
say what is wrong.

**Counter-example.** A top title at 13% of the frame and a lower third 65 px outside the portrait safe zone do not share a spacing system. Anchor each role to the same theme step and resolve both sides together.

## 37. Name the moments to check in the scenario

The author knows where a card must read, a loupe must sit over its subject, a subtitle must stay off
a slide. Write those moments into the scene (`stills: b2+0.3 :: the card is readable`); the build
writes them to files beside the film. The build report names the actual time for each moment.
Preview that moment.

## 38. A change of look rebuilds what the look is baked into

Screenshots of earlier films, a vertical cut inside a longer film, landing-page captures and live
takes carry the old look in their pixels; rebuilding the film does not touch them. Before a rebuild,
list every such input with where it came from and how it is remade, remake it, and check that its
file changed.

**Counter-example.** A theme tour can display an obsolete theme sheet or a take with baked-in old colors even after the scenario is rebuilt. Regenerate the affected inputs in the chosen look.

## 39. The sheet you look at must not hide what you look at

A contact sheet or a theme sheet is an instrument, not decoration: a label placed over a card's text
hides exactly what the sheet is meant to compare. Put labels where the frame is empty.

## 40. The strongest result gets the strongest shot

Give the pivotal result enough space, contrast and time to be understood. A small change may need a close view. A punchline may need a short, clean reveal. If readers must compare two states, keep the reference visible. The viewer should be able to tell why this moment matters.

**Counter-example.** A headline result shown for two seconds among eighteen equal-length synthetic clips loses its importance. Give that result more prominent framing and reading time.

## 41. The inventory serves the story, not the other way round

Follow a question through to the answer. If you have an inventory, group capabilities by their role in that explanation. Read the resulting spoken text on its own and restore the missing connection wherever it starts sounding like a list.

**Counter-example.** One hard-cut clip per capability-table row produces a catalogue, even with complete coverage. Group related capabilities into story beats and connect the changes.

## 42. Stage the feature in content that looks like real use

Show the capability in documents that look like the boards and decks people really make — real-looking
content, real layouts — not in synthetic grids of identical shapes. An animation that reflects no real
use case reads as a tech test, not as a product.

**Counter-example.** A grid of identical shapes with no realistic content demonstrates a renderer test, not a useful product scenario. Stage the feature in boards or presentations that resemble actual use.

## 43. The filmed material is designed too

The theme styles what the tool draws; the product material in frame needs the same care. Give it a
deliberate palette that agrees with itself and with the film's theme, a contemporary look, and varied
kinds of motion. Clashing colours or many identical animations read as crude, whatever the camera does.

**Counter-example.** Five hundred copies of one movement in unrelated colors make a stress document visually crude. Coordinate the palette and vary motion by its purpose.

## 44. Captions and cards speak in the film's chosen voice

Write captions in engaging, natural language appropriate to the film. A trailer may reveal features vividly; a mechanism explanation names its cause and consequence precisely. Keep the wording vivid while naming what is on screen (rule 16): no "not just X but Y", no slogans,
no forced triads ([the visual-design guide](visual-design.md), "Words on screen"). Vary the cards' form and entrance so they do not become
one repeated template.

**Counter-example.** Identical descriptive cards do not carry a trailer's energy or a mechanism's precision. Use the chosen voice, name visible facts and vary card form where the meaning changes.

## 45. Choose a camera move for its purpose

Choose the camera motion from the viewer’s need (rule 7). Keep framing stable when comparing states or revisiting a control. Change the move when the task shifts from locating a subject to reading it, following it or understanding the wider system.

**Counter-example.** Repeating move → hold → return over the same cropped recording makes the camera mechanical. Choose each gesture for the moment rather than repeating one routine.

## 46. Keep the picture sharp: record big, encode once

A push-in crops the take, so record at a resolution high enough that the tightest crop is still sharp.
Do not pass a take through extra lossy encodes (webm → mp4 → film): every pass makes the picture
muddier. For a supported scene over a take recorded with `recordTake`, the build re-runs the take
script and the browser zooms the live page, keeping text sharp; keep that script runnable from its
folder. Check the scene conditions in `references/capture.md` and the build's `live-camera` warnings: when
live recording is unavailable or fails, the push-in stretches the recorded pixels.

**Counter-example.** Encoding Playwright WebM to MP4 and then encoding it again in the film compounds loss and makes push-ins muddy. Keep the original take and encode the final film once.

## 47. Track unresolved feedback through the revision

Keep the original intent of feedback. For a local correction, revisit the affected moment and any join it changes. When requests interact, track what is still unresolved in the existing work record. Tell the owner about any judgment that still requires unavailable material.

**Counter-example.** Dropping earlier remarks from the current checklist lets the same defect survive into another cut. Keep each unresolved remark until its applicable evidence shows the fix.

## 48. When cuts keep failing, rethink the concept

If successive cuts only fix defects and the owner still says it is not a film, stop patching: go back
to the story, the genre and the material. Read the source and staged changes against the intended audience. Ask the human viewer for a concrete judgment if the question depends on experiencing the cut.

**Counter-example.** Repairing local defects across six versions can leave the same weak concept while every mechanical check is green. Reconsider story, genre and material when the whole film still fails its purpose.

## 49. The quality bar depends on the audience

Start with the source and build observations. Read the export timeline with the audience's viewing conditions in mind. Colleagues may need a precise reproducible step. A first-time visitor may need the situation explained without sound. An expert may need a caveat more than another introduction. See [voice and permissions](workflows.md#voice-and-permissions).

**Counter-example.** An internal introductory player may be inadequate for an external audience. Choose the player for the stated audience; obtain the voice choice independently.

## 50. Camera moves need time — lint estimates it, the build measures it

A camera move needs time to arrive, hold and leave; `references/overlay.md` gives the minimum hold and gap.
`build --check` estimates the timing from the beats. The build measures the actual move. Compare the measured arrival with the action and available focus observations. Flag any remaining visibility question.

**Counter-example.** Focus moves that collide with an overlay can appear valid at estimated narration times. Inspect their positions using the final measured speech.

## 51. Subtitles: readable first, big enough, one accent at most

Subtitles are the words for everyone watching without sound, so they must read on any frame. The
default outline uses white letters with a dark edge and no plate. On a busy
interface choose the dense plate explicitly with `captions: {"look":"plate"}`;
it separates the line from coloured detail. A drop shadow alone or
coloured letters without backing fall apart on a light interface. Keep them large — about 8% of
the frame height per line in a landscape film, and larger in a vertical one (`references/text.md` gives the sizes
the tool draws) — and within two lines. Colour carries at most one word per line: the karaoke word or a
keyword, in a colour that still reads against its backing. Sources and numbers:
[the subtitles research](research/subtitles.md).

**Counter-example.** 41 px subtitles in a 1080p frame occupy under 4% of its height; a two-thirds-transparent plate over a light UI gives white-on-grey text insufficient contrast. Use a readable final size and backing, especially in portrait.

## 52. Transitions express the relation between scenes

First establish the relationship. Continue an action across the cut, give a new topic a reason to begin or let a deliberate break mark a change of event. If viewers cannot tell why the next passage belongs here, repair the missing link before picking an effect. See [editing](directing.md#edit-across-a-change).

The quiet default is no transition at all: scenes fade through their own fades. Use one or two kinds in
a simple film as a starting grammar, then expand it when another relation needs a different transition. Pick them for what the cut means — a change of place or topic (`cube`, `whip`, `push`), the same
thing carried to its detail (`morph`), a hard cut on the beat in a trailer (`cut`), a pause into black or
white before a title (`dip`). Keep `dots` and `pixelate` off text: they shred letters mid-cut.

**Counter-example.** Fading through black at every seam softens an action trailer that needs hard cuts. Choose cut for a beat and reserve dip or fade for a meaningful boundary.

## 53. Move the subtitles, never pad the content

The frame of a real screen is filled to its bottom with that screen. When the subtitles would cover
something the viewer needs, move the subtitles (`captions: top` on the scene, or a shorter line) or push
in on the subject — never add empty space under the page to clear a band for them. To raise a subject,
scroll through the product's real content or move the camera; a scroll that needs invented space below
the content is the sign that the subtitles are in the wrong place.

**Counter-example.** A 60vh grey filler under a phone interface wastes the lower third and cuts the product off. Move the subtitles or reframe real content without inventing padding.

## 54. Cut a piece from mark to mark

Name the start and the end of every shot in the take with `take.mark()`, the end before the next
navigation or scroll that changes the screen, and cut the scene with `from: @start` and `to: @end`.
Seconds counted by hand from a mark go stale the moment the take is recorded again.

**Counter-example.** A slice defined as a mark plus four seconds becomes stale after re-recording and can leave a caption over the next screen for 3.5 s. Mark both boundaries and keep navigation outside the slice.

## 55. A three-second probe take before the whole take

When resolution or layout is uncertain, record three seconds with the intended viewport, scale and
theme. Check the physical recording dimensions, source layout and font sizes against the export.
If the numbers leave a question about full-size clarity, inspect the local frame at the intended size.
`references/capture.md` explains how the tool sizes the recording.

**Counter-example.** A 432×768 CSS viewport recorded with device scale factor 2.5 can produce a small picture in a 1080×1920 output when recording scale is misconfigured. Verify viewport, output scale and font size on a short probe before the whole take.

## 56. Every factual clause of the narration is checked against its source

Before the draft, hold each clause that states a fact — a count, an order, who did what — against the
frame, the transcript or the data it describes, and correct the words, not the viewer's memory. A test
role is named as one ("the test user"), and a translated request is marked as a translation, not quoted
as if it was said. A derived number is marked as derived, an unknown one is said in words, and a time
names its time zone.

**Counter-example.** Calling start and end markers "eight steps", describing simultaneous proposals and questions as sequential, presenting a test role as a real person, or quoting a translation as the original misstates evidence. Preserve the source's counts, order and status.

## 57. Review at the size the viewer sees, and between the stills

Use output dimensions, measured legibility, named beat focus and full-frame hold geometry to check the intended reading experience. The machine compares sampled regions with the final composite. Exported stills remain available for the human viewer.

**Counter-example.** Good layout at the source size can become illegible after a crop. Inspect the reported crop, output measurements and focus failures before accepting the shot.

## 58. One subject per frame, large, in every format

Every explanatory frame holds one main subject large enough to read at the viewer's size. An empty
band a third of the frame high is a defect in an ordinary slide, page or take. Trailer cards (`slides.card`,
`slides.titlecard`) deliberately hold one to three words in a sparse frame; judge their rhythm in the
trailer instead of treating that space as a filler. A frame that is only a centred title is otherwise
a title without the product: put the product, its result or the evidence beside the words. Check the
composition in every format the film ships in; a vertical build re-centres a slide by itself, but it
cannot add a subject that is not there. The catalogue of composition clichés — identical
cards, a grid symmetric everywhere, an infographic as the main image — is in
[the visual-design guide](visual-design.md).

**Counter-example.** A title and two lines of copy without the product make an opening interchangeable with another product's. Place the real product or result beside the claim.

## 59. An entrance serves reading

An element arrives in about 0.7 s and a slide is complete about two seconds into its beat; then the frame
holds for reading — about 15 characters a second plus a second (rule 5), about 13 on a phone. Pick each
entrance for what it says: a column from its side, a step after the one before it. Kinetic text emphasizes selected moments rather than becoming an automatic entrance on every heading. A deliberately typographic film may use it recurrently; preserve reading and vary its role. The 0.7 s and 2 s come from pages and are a
starting point for films; the frames decide.

**Counter-example.** Fading every block up and animating every title's letters hides the entrance that matters. Use quiet reading states and choose kinetic emphasis for relevant moments.

## 60. Establish the whole interface and preserve its truth

When understanding a fragment depends on its location, establish the complete captured viewport or retain a recognizable locator. A real screenshot may be presented with perspective, orbit or a device frame when that staging introduces depth or the product; settle into a readable view for interaction and detail. Perspective changes presentation, not the provenance of the screenshot. Label invented or reconstructed UI as illustrative, and give real browser frames their real address. Do not impose a once-per-film quota. A camera can travel from that whole to the detail the narration names. A transition says what the cut means (rule 52); `glitch` is
chromatic aberration, a glowing circle `mask` from a point is decoration, `cube` and `zoom` belong to a
change of place.

**Counter-example.** A tilted dashboard in browser chrome with a placeholder address misrepresents its provenance. Establish the real interface whole, use its real address, and label a reconstruction as illustrative.

## 61. A sound accent follows the law of a colour accent

Give the decisive word or action space. A pause can keep attention on the result. A sound from the next place can prepare a change of scene. Let speech, movement and music support the same emphasis or separate them in time. See [phrasing and pauses](sound.md#shape-a-spoken-passage).

**Counter-example.** Four identical hits where one decisive accent would suffice sound like a parody. Let accents mark meaningful moments and preserve the narration.

## 62. The subtitle face is chosen, and the word lights by colour only

Subtitles read at WCAG AA contrast, 4.5:1, measured on the final colour with its opacity, for the line and
for the lit word. The karaoke word changes colour only — no scale, no pop, no bounce. Capitals belong to
trailer cards of one to three words, not to subtitles. The face is the theme's own subtitle face
(`--sub-font`): a sans of medium or semibold weight with full Cyrillic, chosen for the theme's mood and
kept for the whole film.

**Counter-example.** Using a theme's serif body face, such as Literata, for subtitles over moving footage impairs reading. Use the chosen subtitle sans face at readable size and light the keyword by color.

## 63. Choose film treatment for the subject and protect evidence

Choose treatment from the intended atmosphere, pace and material. Preserve colors in evidence whose meaning depends on color: `teal-orange` can regrade a real interface into colors it does not have. Grain may add texture to footage or drawn material when the texture earns its encoding cost. `flash` and `shake` give a chosen impact weight, typically with sound on the same anchor; they are strongest in trailers but are not reserved by genre name alone; `overlay.bursts` marks one moment of success, not
confetti on every card. A clean digital frame looks raw in a trailer and honest in a demo.

**Counter-example.** Per-pixel noise can make six seconds of slides weigh 53 MB instead of 1.6 MB and an eighty-second showcase weigh 783 MB. Choose texture for a purpose and inspect its encoding cost.

## 64. Give the opening distinctive evidence

Give viewers enough to follow the first turn without the brief. A striking image can catch attention while leaving its meaning unclear. Show or tell what gives it consequence. For an open choice, establish the need before naming an option. For a familiar task, the action itself may suffice. A story may delay the explanation while making the stakes felt.

In a short product demo or release, show the product or its result in the first few seconds. A title can name the product's mechanism. Use `stills` at 0.5, 1.5 and 3 s to mark useful checks for that kind of opening. Ask whether the source and its first visible state identify this product. A tutorial can begin with the problem or a map of the relevant entities. When the material needs the interface to establish the problem, set the
problem over a real frame of the product (`slides.hero` with the screen as its `image`) or after a
one-second teaser of the result. The playbook records how the sources disagree on the length of the
opening window.

**Counter-example.** A film opens on a solution. In a comparison this can make the choice look settled. In a demo of that very solution it can be exactly what the viewer needs.

## 65. The film ends on its result

Close on the result, implication or synthesis the audience came to understand. If the choice remains open, show what evidence would distinguish the paths. Keep a request inside an illustrative clip separate from the film’s own ending. Use one short next step when the audience needs one. A trailer can end on one title card and a short vertical film can lead its last frame back into its first.

**Counter-example.** Several end titles or an empty box with two buttons weakens the close. End over the promised result with one next step, or one title card for a trailer.

## 66. Coordinate motion around an understandable focus

A page lets its reader reduce motion; a film cannot. Give a frame a clear hierarchy: a leading action, supporting movements and any subdued ambient layer. Several coordinated movements can describe one cause: a value travels, a connector draws, code highlights and the camera follows. Separate them when they introduce independent facts or prevent reading. Keep ambient motion out of text; omit it during a reading hold when appropriate. Every drawn scene has a
readable final state; the karaoke word does not scale; a film for a page ships a poster the page shows to
a reader who asked for less motion (`web --poster`). Rule 9 asks the scene to develop, while allowing a stable result and purposeful reading holds.

**Counter-example.** A breathing glow, drifting grid, travelling sheen and live particles behind the same slide create unrelated constant motion. Coordinate movement around the intended focus and quiet it for reading.

For a technical explanation, a worked value should reveal the mechanism where the listener needs it. Keep a stable owner in view while its value changes, or show the two call sites together while control passes between them. Use the [named moments and scene examples](directed-scenes.md#follow-the-subject-through-a-sentence) to decide where emphasis should move or remain still.
