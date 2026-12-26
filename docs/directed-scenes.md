# Direct a scene around a visible change

When explaining a mechanism, keep the subject recognisable, time the action to the relevant words or visual cue, and leave the result readable. Show who owns a value, what crosses a boundary or which condition selects a result. A camera move can point to evidence. It cannot supply the missing event.

Choose the view from [the viewer's question](directing.md) and [coordinate the actions](combinations.md). Use Report for named objects in a document, [ordered phases](#shared-scene-time) for a page with checked focus and reading holds, or [parallel events](staging.md) for overlapping actions, recordings and captions. Inspect the result with `frames story.md --strip` before export. The examples below offer alternatives to adapt.

## Keep the cause and the result in view

In the [print shop](../example/technical-views/README.md), two functions once chose their own rate. Restoring equality at the boundary changes the twenty-print order. Saying only “both now show 60” hides the cause and the risk that a shared rule could be wrong. Label an illustrative scenario as such.

```text
@moment equality
@hold formula :: count >= 20
@with test large for 1.5s
The equality includes twenty prints. The lower rate applies to every print.
```

All lines belong to one paragraph. The camera target establishes the search root unless `focusRoot` selects another unique scope. The three names refer to `data-scene-target` objects. For a held expression use its exact text. Keep explanatory notes outside the copied code. In a Report excerpt, `lineStart` gives the original first line and a cue's line number is relative to that excerpt. A note can point back to the receiver as the result arrives.

Use `@focus` for a moving subject, `@hold` for a stable frame around a readable anchor. Content inside a stable object can change. `@with` is optional and asks to check the other subjects throughout that same hold. The optional time is a minimum duration. A gap inside it fails the hold. Do not combine disconnected glimpses. This extra comparison costs render time, so use it when the explanation depends on seeing both objects together.

If a shot fails, distinguish the words, the address and the time. Leaving out the old rule needs a script edit. Highlighting multiplication during an explanation of equality needs a target edit. Hiding the right line behind the caption needs a layout edit. The inspector can locate a real but irrelevant expression. Only comparing the source, the statement and the visible change establishes relevance.

A standalone page can expose a log under disclosure. A filmed passage must supply the relevant entry itself. Inspect the selected composition before the shot, then read the build timeline and `review film.mp4 --around id --audience` for the text observed near the cue. Flag any placement that the samples cannot establish. Page preview time is illustrative. The build rebinds the steps to measured speech. Keep print and reduced-motion versions useful by preserving the final meaning in the page.

## Orient the viewer before focusing on a detail

<a id="show-the-whole-interface-before-a-detail"></a>

When the explanation depends on locating a control or result, first establish the relevant application viewport, in any output format. The viewer must be able to place the navigation, workspace and the panel being discussed before a spotlight, zoom, magnifier or crop draws attention to that panel. A recognizable landmark or a prior overview can carry that context. After navigation, establish the new screen when its location matters to the next action.

The whole screen is a map; it does not need to make every small label readable. The following detail shot is where the viewer reads the control or result. Put that movement on the narration: the first paragraph names the workspace and the location of the subject, the next names the detail and carries the push-in. Keep a recognizable landmark during the travel, or use `overlay.loupe` when the whole screen should stay visible throughout.

| Material | Establishing view | Detail |
| --- | --- | --- |
| Live product take | Record the whole relevant application viewport from the start | `autoZoom`, marked `spotlight`, or the real capture camera |
| Saved `page` or `report` | Begin with the whole screen/section visible and `zoom: 1`; reserve the opening paragraph for orientation | A `spotlight` or `overlay.camera` cue at `b2` or later |
| Screenshot | `slides.shot`, a `device` frame, or a full picture in a Report object | A following camera move, loupe or detail composition |
| Native portrait application | Show its whole portrait viewport first | The same narrated detail sequence |
| Unmarked supplied recording | Default `fit: contain`, a device frame, or a separate full-view opening | Detail scenes cut from the same recording |

A viewport is the complete screen currently captured, not a whole long scrollable document. Crop private data before capture while retaining enough of the application layout for orientation. For a supplied fragment, establish its location with a whole-screen image, a visible landmark or an existing overview when the viewer needs that context.

## Use Report as a scene composition tool

A `report` scene rebuilds the original declarative Markdown with Agentic Report. Report owns responsive arrangement and named-object state; Screencast binds its cues to the measured narration clock. It is useful for explaining how an interface or subsystem works when a live take cannot expose the mechanism. Label pseudocode, invented values and diagrams as illustrative; use a real take to prove product behavior.

| Question | Report `composition.kind` | Typical visible action |
| --- | --- | --- |
| What changed in this model, and which code does it? | `diagram-code` | Copy inherited content, replace the local value, focus the corresponding code lines |
| Which branch runs? | `decision` | Establish the predicate and both outcomes, then trace one concrete input |
| What changes state? | `lifecycle` | Name the current state and trigger, trace its transition, and hold the next state |
| Where does the input travel? | `pipeline` | Connect stages, then transfer the value along the route |
| What is different, or what two results come from one source? | `before-after` | Replace a result and compare the two objects |
| Where does this fragment belong? | `overview-detail` | Keep the full interface beside its explanation and focus the relevant object |
| Who owns the value before and after this step? | `ownership` | Copy into an independent owner, or transfer out of a temporary owner |
| Where is each responsibility defined? | `layers` | Group peers by layer and label the cross-layer dependency |
| Which owner acts or receives data next? | `swimlane` | Place steps in each participant’s lane and trace the handoff |

Inside `::::composition{id="..." title="..." kind="..."}`, write `:::object{id="..." title="..." role="..."}` with ordinary Markdown, an image, diagram or code fence. Roles are `visual`, `source`, `result`, `code` and `detail`. Then write leaf cues:

```markdown
::cue{at="b2" action="copy" target="source" to="local" duration="0.8"}
::cue{at="b2+0.8" action="focus" target="code" lines="1"}
::cue{at="b3" action="replace" target="local" value="Glow + new shadow"}
::cue{at="b4" action="compare" target="source" to="local"}
```

The actions are `reveal`, `focus`, `connect`, `trace`, `copy`, `transfer`, `replace`, `compare`, `camera` and `annotate`. `copy` leaves the source intact; `transfer` empties it when the value arrives. `replace` changes the body to plain text while keeping its title; pre-author another object for a complex Markdown/code state. `connect` draws a labelled route; `focus` selects an object or code lines; `compare` emphasizes two objects together. `camera` is a restrained stage move. For an actual reading close-up, use the film's camera or loupe.

Object names are local to the composition; destination objects must be distinct and already authored. Movement defaults to 0.6 seconds, and a dependent replacement should follow arrival. Cues at the same anchor run in source order. A stage supports 1–16 objects and up to 64 cues. The Agentic Report skill's `references/directed-scenes.md` and its generated directive schema give the complete grammar.

### Separate the stable map, changing values and attention

Keep an architecture object's component name, responsibility and location stable. Use named `slot` regions for a changing example value, or a separate example/detail object for a different representation. `copy`, `transfer` and `replace` accept `slot` and destination `toSlot`, so the operation can develop without replacing the component's definition. A stable owner containing slots is changed through its named value. Report reserves the declared value states' height at the current width and reconstructs them on seek. Slots appear after the stable body; source assets still need dimensions for predictable sizing.

In a split frame, keep the map or the original state readable in one region. Use the other region to bring in the called method, the value it receives and the result it produces. Reserve the space the detail will need before the first reveal. Give a wide listing its own reading view and return to the same landmark when the viewer needs the map again. For an interface action, show its initial state, the recorded action and the changed result during the relevant lines.

`scene-group` keeps related objects within a named boundary; `layout="row|column|grid"` and `align="start|center|stretch"` arrange them independently of the explanation's `kind`. The automatic pipeline uses its actual number of spatial elements up to three columns. A common reading edge suits a chain, paired axes suit comparison, and groups suit common ownership or lifecycle. Use an existing Report flow diagram with groups and layered/orthogonal routing for a complex dependency network. Do not force every relationship into the same grid or fill intentional space merely because it is empty. Report's directed-scenes reference carries the exact syntax and complete grouping example.

Focus adds emphasis and preserves full context by default. `emphasis="outline|halo|brackets|underline"` expresses different reading accents; `dim` explicitly isolates a detail, and `none` releases attention. Its duration controls the transition from the previous focus. Prefer additive accents for diagrams and code; automatic darkness makes their relationships unreadable. `trace` takes `target`, `to`, `duration` and optional `effect="beam|pulse|packet"` for a transient directional pass. `connect` establishes the relationship, `trace` shows a pass, and slot copy/transfer demonstrates actual changing data or ownership. Combine their meanings when they explain one event.

```markdown
::cue{at="b2" action="copy" target="source" slot="value" to="local" toSlot="value" duration="0.8"}
::cue{at="b3" action="replace" target="local" slot="value" value="Independent result"}
::cue{at="b3" action="trace" target="source" to="local" effect="beam" duration="1.2"}
::cue{at="b4" action="focus" target="code" lines="2-4" emphasis="brackets"}
```

These anchors describe the example's narration. Select each actual anchor from the spoken operation; a generator must not put every mutation or connection on its second beat. If two parts require independent close reading, hand attention between them rather than highlighting both during unrelated claims. Measured timing, direct seeks and reduced-motion behavior belong to the same scene clock; no new validation loop is required. Existing WebGL perspective/layers/orbit can introduce depth where it explains the subject, while SVG paths and DOM accents keep text and relationships aligned during reading.

### Bind the picture to speech

In a filmed Report, `b1`, `b2`, `b3.end` and offsets such as `b2+0.4` resolve to the scene's actual measured paragraph starts and speech ends. They are not guessed seconds. Changing voice or narration length changes these moments automatically. Report's standalone three-second beats are a preview convention, not final film timing. A missing paragraph anchor fails rather than silently using a different beat. Direct seeks reconstruct object state, including undoing a later replacement; static, reduced-motion and printed Reports show final object values.

A source scene needs no additional composition scheduling field:

```markdown
## edit · report
report: reports/first-edit/report.md
target: [data-composition-id="first-edit"]
mustRead: [data-composition-object="shape"]
zoom: 1
spotFrom: none

The shape first inherits both effects from its layout.

Before its first local edit, the inherited value is copied into the shape.

The edit replaces the shadow and keeps the glow.

The original and the local value now differ in one property.
```

`target` selects and frames the complete composition stage, excluding surrounding page introductions and source links while reserving a caption lane; use a specific composition id rather than generic `[data-composition]`, which other Report section layouts also use. `zoom: 1` preserves the authored arrangement, while `spotFrom: none` prevents the page provider's default whole-stage spotlight from competing with object cues. Every selected stage cue anchor must refer to a paragraph present in this scene narration. A page can contain multiple stages with different beat counts; the target binds only its composition, including annotation end anchors. Without a composition target the whole page shares the scene's clock. Add an explicit film camera cue only when it earns a separate close-up.

Selecting the entire composition hides its interactive copy buttons during filming. Select a nested element if the controls themselves matter. The interactive document retains its controls.

A spotlight camera holds its fitted scale after arrival. A requested `pan` continues along the target during the hold. On a static technical shot, read the reported hold geometry over the reading beat. A code line and its label should retain their positions until the return starts.

A named composition uses the same caption-free viewport for its overview, automatically fitted close-ups and return. The camera moves continuously from the fitted overview; a complete subject stays clear of top or bottom captions through the move and hold. Middle captions remain an overlay. `scale: 1` emphasizes the target while retaining that overview. Other explicit scales remain authored multipliers and can crop the subject. Ordinary page cameras retain their page framing. For code, select the actual `pre code` after establishing the source and owner; give separate fences separate reading moments, for example `pre:nth-of-type(2) code` within the named object.

### Choose the Report compiler

For `report` scenes, use Node.js 24.18 or newer. In the film project, run `npm install --save-dev --save-exact agentic-screencast agentic-report`. This also sets up the [shared reading and interactive view](staging.md#share-markdown), source contract 2 and precise timing of isolated models through `sample`. A standalone film without Report scenes needs only Screencast.

The film project's package takes priority over a package beside Screencast. The compiler must match the optional peer dependency in Screencast's package manifest. If it is missing or differs, run the command in the diagnostic from the film project. No version goes in the script.

For a preparation script, import `resolveReport` from `agentic-screencast/compiler`. Call `resolveReport(process.cwd())` in the film directory before writing files. It returns the checked package directory (`root`) and compiler file (`entry`) without running Report. An optional second argument selects a built package directory. A different installation in the film's own `node_modules` blocks that selection. The function makes no installation changes.

For the interactive comparisons in Report, start from `extensions/compare-cases` in the Report installation. Read the [model samples](reference.md#read-an-export) in order. Check that the input precedes the result and that the answer stays hidden until the reveal. If the conclusion depends on a drawing alone, a short label or narration can make the change explicit. Use [reading intervals](reference.md#reading-intervals) to check where a step falls relative to both cuts.

Use a `report` scene to rebuild the Markdown when the source changes and inspect its cues with `visualScript`. If you already have self-contained HTML from that compiler, use `page: model.html` in a `page` scene. The model runtime travels inside the HTML. Rebuild the HTML after changing the source.

## Show the operation in the real code

Report `annotate` attaches a short presentation explanation to a code object without changing its fence or copied text. It takes `target`, plain-text `value`, optional excerpt `lines`, optional related object `to`, and optional `until` on the same measured speech clock as `at`. The note locally accents the indicated operation; a separate `focus` hands the scene's main attention to code and then back to the mechanism. Each annotation belongs to the actual narrated operation, not a generic second paragraph.

A code object can choose `notes="below|beside"` and `lineStart` for its original excerpt location. Beside falls back below when the code block itself is too narrow; a large overall viewport does not guarantee a broad code column. Keep the source file and method in the filmed title, exact identifiers on screen, and enough reading time. Use a following camera/loupe when the excerpt needs a closer reading shot, then return to the map. Notes may explain an argument, stored field, call, returned result or boundary; they do not carry a full transcript.

```markdown
::cue{at="b2" until="b2.end" action="annotate" target="method" lines="2-4" to="result" value="The method resolves the input and returns the local result."}
::cue{at="b2" action="focus" target="method" lines="2-4" emphasis="brackets"}
::cue{at="b3" action="connect" target="method" to="result" relation="data" value="return value"}
::cue{at="b3" action="trace" target="method" to="result" effect="beam" duration="1"}
::cue{at="b3+1" action="focus" target="result" emphasis="halo"}
```

A `connect` relationship can name `call`, `data`, `event`, `dependency`, `ownership` or the default generic `relation`. Its label names the concrete method, payload, event or owner. Show the distinction in the picture when the map mixes them; an arrow labelled “next” cannot explain every kind of interaction. In a static/reduced-motion Report, all authored notes remain available. A film shows the note appropriate to its current time and preserves backward-seek behavior.

Read the Report directed-scenes reference for complete syntax and its real-code execution example. The example extracts complete actual address/line-label functions, runs them on illustrative inputs, and shows their real returned values. When explaining another product, replace these with inspected methods and data. The picture should let a viewer follow the shown mechanism without voice or subtitles; narration supplies interpretation instead of asking for another simultaneous reading task. Keep component responsibilities stable and let values, actions and anchored explanations develop.

## Integrated real-code and pronunciation example

[Directed code execution](../example/directed-code-execution/README.md) combines two actual Report functions with illustrative inputs and their real returned results. One short method sits beside its input/result group; a longer method takes a broad row. The shared Report source has stages with different narration lengths. The scenario selects each stage, annotates the actual operation, traces its returned value and hands focus from code to result. Its dictionary prepares Russian pronunciation while retaining exact identifiers in code and captions. `prepare.mjs`, `speechPlan` and `frames` work without a film or paid synthesis; these are tools and examples, not extra approval gates.

## Worked directing recipes

### Inheritance and the first edit

Use `diagram-code`: the original owner and the local owner beside the operation. Show the relationship, copy the inherited value during the second paragraph, change one property during the third, then compare the owners. Focus the code line that performs each operation. Stable titles preserve identity while the body changes.

For the opening, a screenshot on `slides.perspective` introduces the subject with a real WebGL camera; a `zoom` transition leads into its mechanism. Read [first-edit.md](../example/directed-compositions/first-edit.md) and the source copied by its [prepare helper](../example/directed-compositions/prepare.mjs). The mechanism itself remains readable and planar so the copy and code changes carry the explanation.

### One semantic color, two results

Use `before-after` with the stored recipe above two results. Draw a connection to the resolved rendering color, replace that result, then connect to the expanded editable recipe and compare the outputs. This shows that the operations answer different questions without turning every paragraph into another identical diagram.

Use `slides.shot` to establish the source, one kinetic title to state the claim and a `move: dolly` before a directional `push` into the two paths. The complete film source is [theme-color.md](../example/directed-compositions/theme-color.md). Its color values are illustrative; replace them with inspected evidence when presenting a real system.

### A change crosses an event boundary

Use `ownership` for model, queue and consumer with code beside them. Replace the model value, connect and copy the notification into the queue, then transfer it to the consumer. Focus the relevant lines and end on the consumer. The queue empties on arrival, which distinguishes delivery from a second static box labelled with the same value.

A `slides.chain` with `enter: tilt3d` introduces the route, then a camera focus emphasizes the boundary and a `push` continues into the mechanism. See [change-event.md](../example/directed-compositions/change-event.md). Do not claim an event consumer implements rendering unless inspected code proves that.

### A full interface becomes a readable detail

Use the complete viewport first when this establishes where the control is. The opening line names a landmark and the target's location. A camera cue at `b2` moves toward the target. Keep the target whole at the end and hold its reading shot. `captions: auto` can account for a measurable page target or a recording's camera area. Use an explicit top placement when the lower screen is the subject. A loupe can keep the complete screen in view.

The buildable [interface-overview example](../example/interface-overview/story.md) shows a whole fictional operations board, a continuous move, and the orders panel. Its [README](../example/interface-overview/README.md) gives the local command. It demonstrates composition, not real product evidence.

## Let existing effects do useful work

New Report actions complement the existing vocabulary. Actively choose from it while arranging a scene, rather than adding the same frame highlight everywhere.

| Scene purpose | Useful existing tools | How to compose them |
| --- | --- | --- |
| Introduce a system or screen | `slides.shot`, `slides.perspective`, `device`, `spotlight`, `overlay.loupe` | Whole screen, named landmark, then one detail |
| Explain depth or a hierarchy | `slides.layers`, `slides.wall`, `slides.perspective`, `enter: tilt3d|flip3d`, supported `move: orbit3d` | Establish the object, reveal its depth, settle where the labels can be read |
| Show a sequence or flow | `slides.chain`, `slides.steps`, `overlay.camera`, Report diagram draw/pulse and composition transfer | Name the stages before the value travels; move along the same axis |
| Show a before/after or numerical result | `slides.beforeafter`, `slides.counter`, `slides.chart`, `morph`, `overlay.glints` | Establish the baseline, make the change visible, hold the result |
| Show a saved interface responding | `overlay.actions`, pointer `drag`, `glide`, `boops`, `thinking`, `toasts` | Press, response, readable result; mark the scene as illustrative |
| State a short claim | Kinetic title styles, `transition: zoom|push|morph`, supported `move: dolly` | One clear entrance or camera idea, then a calm reading hold |

Read the kind's schema before choosing `move`: different kinds support different moves, and a chain does not accept every slide camera name. Report pointer tilt/depth effects need a pointer; they do not become a filmed 3D camera simply because a screenshot is taken. Large flashes, shakes and particle bursts belong to a genre and a specific moment, not every explainer frame. Use the [motion-design guide](motion-design.md) for curves and effect recipes and [visual-design](visual-design.md) for type, spacing, image treatment and theme choice.

Code objects in `pipeline`, `before-after` and `ownership` receive a complete row below the visual objects; use `diagram-code` for shorter code beside the mechanism. `focus` without `lines` leaves code lines at full opacity; an explicit line selection adds a local accent while preserving the other lines; `emphasis="dim"` explicitly dims them, and a later focus clears the selection. Connections use live object-boundary ports, rounded routes around visible objects and persistent arrowheads. Labels follow free route space; compact moving copies follow the same route between their owners. Attachments update during entrances, body replacement, fitting and camera movement. Keep owners separate and transfer short readable values rather than a full code listing.

Vary the composition when the viewer's question changes: a screen for orientation, a diagram beside code for a mechanism, a route for delivery, a comparison for the result. Keep a stable visual identity and a limited set of transitions. Effects should make these relations visible and give important moments weight; constant jitter beneath reading text works against that.

## Automatic vertical overview

When converting a landscape scenario with `build --format vertical`, a `page` scene keeps its original landscape viewport. The camera first scales that complete screen to fit the portrait frame, with centered space around it, then blends into the authored detail path. This avoids both relaying out the application's screen and opening on an unexplained crop. A native `pageVertical` replacement is laid out as its own page. Author an overview or landmark there if the audience needs orientation.

The same overview applies to reframed capture takes identified by `.marks.json` or `autoZoom`. Opening actions continue at their recorded times; the conversion does not trim, freeze, repeat or postpone them. A capture without focus stays in its contained full view. A frozen video frame uses the page-camera path. Ordinary unmarked supplied video retains its existing crop behavior, so establish a UI recording explicitly with `contain`, `device`, or a full-view opening when it is not a capture take.

The opening hold is at least the smaller of 1.2 seconds and one fifth of the scene, and continues until the first focus cue when that is later. The transition takes up to 0.9 seconds, also bounded by one fifth of the scene. This camera path is a function of scene time. Use a deliberate opening paragraph and `b2` focus for a meaningful orientation, rather than putting the first action into a tiny crop at time zero. The automatic overview protects spatial context; it cannot invent a missing establishing screen or restore detail absent from a low-resolution source.

Captions, titles and cards render separately at output size, while interface highlights follow the material's camera. For a messenger or embedded film use `zone: plain`; a feed uses its platform zone. Whole-screen labels may be small during orientation, but the target must be readable in the following close-up. Check those two moments in the authored plan and build observations.

## Preview the actual portrait window

`frames story.md --format vertical --strip --inspect` shows the opening overview and detail window of converted pages and captures. Native `pageVertical` sources keep their portrait layout. Check the strip's timing labels before relying on a speech cue. An explicit `scale` multiplies the view. Portrait conversion already enlarges the landscape height, so a small additional multiplier may suffice. Omit scale for the fitted target default, use `pan` for an intentionally wider reading area, or a loupe to retain context. For live capture, a broad text block may need a smaller explicit zoom or a `withFocusCard` without moving the camera.

For takes trimmed at fractional marks and previews between recorded frames, the decoded interface must remain visible beneath its captions. Use the existing geometry and warnings, checking the camera and caption positions in the source. Check the [local preview](workflows.md#technical-verification-and-handoff) near the cut.

For a moving clip with `speed` or `spotlight.slow`, use `frames --timing-from film.mp4` to retrieve the exported frame at its edited timing.

## Follow the subject through a sentence

A viewer can know what the product does and still have no way to identify the owner of a value. Establish the participants at the scale that reveals their relationship. Keep a familiar map in view when it lets the viewer follow a different call, move its value to the receiving object, or open the method responsible for the handoff. A different question may need a second map. Stable names connect the views. A still expression can support several spoken clauses while the viewer examines it. When the next clause describes a different operation, place emphasis where that operation becomes visible.

A narration paragraph can contain several measured parts. Put a marker on its own line at the point where a new part begins.

```text
@moment dispatch
@hold caller :: send(id)
The caller sends the ID,
~ The caller sends the eye dee,
@moment accept
@focus receiver :: accept(id)
and the receiver accepts it.

Both components now refer to the same value.
```

A plain HTML scene can reveal a value using CSS under `html[data-sc-moment="accept"]`. The stage removes that attribute for the next unnamed part and after speech ends. Keep the map in its original layout while changing emphasis or a small region of content. An ordinary Report page can use `::cue{at="b2@accept" action="trace" target="caller" to="receiver"}` to show the connection. In the film, the name binds that action to the measured part even after a new line of narration has been inserted before it. The standalone page uses its own b2 timing.

Read the timeline returned by `build` alongside the authored scene. The overview resolves Report actions, destinations and expressions; plain HTML remains available at the listed material and target. Repeated focus is a question for the editor. It can be a good choice during an extended reading. The build receipt separately shows which moments and routes were sampled, which result objects were visible, and whether each had active emphasis. A sample can verify geometry and timing. To assess the explanation, identify the operation the viewer can follow from its cause to its consequence. The paired Report and Screencast lifecycle sources are in the [technical views example](../example/technical-views/README.md).

Choose the view by the question. A structural view shows ownership and dependency, a dynamic view shows the order in which the same participants collaborate, and separate views can use different scales. Introduce project terms where a reader with the expected technical background first needs them. [C4 diagrams](https://c4model.com/diagrams), [C4 dynamic diagrams](https://c4model.com/diagrams/dynamic), [Google Technical Writing on audience](https://developers.google.com/tech-writing/one/audience).

## Start from a buildable explanation

Choose a source by the question the viewer is following. A map can stay in view when the action needs an anchor. Reframe when the question changes.

| Viewer question | Example source | What the author replaces |
| --- | --- | --- |
| Who depends on whose contract? | [Architecture walkthrough](../example/architecture-walkthrough/README.md) | Layers, owners, kinds of edges and exact names. |
| Who calls and receives the result? | [Layers and participant lanes](../example/technical-views/dispatch-story.md) | Participant lanes, calls, payloads and named handoffs. |
| Why does this input take a branch? | [Decision](../example/technical-views/decision-story.md) | Real condition, inputs and visible outcomes. |
| How does the same state move? | [Lifecycle](../example/technical-views/lifecycle-story.md) | Object identity, states, events and transitions. |
| What changed at the API boundary? | [Contract comparison](../example/technical-views/interface-boundary-story.md) | The same input on both sides, old and new operations, the changed guarantee. |
| Can the subject be shown in a real running interface? | [Live capture](../example/live-capture.mjs) | Authorized start state, selectors and an observable result; keep the recording and marks. |
| Does the idea need a surface of its own? | [Authored page and capture](../example/technical-views/guided-story.md) | A purpose-built diagram, chart or interactive model. Bind its changes to named events or record its controls with `capture-guided.mjs`. |
| Where does one object change hands? | [The same delivery on a map and in a drawing](../example/staging/story.md) | Route, recipient and interval. Compare [HTML elements](../example/staging/route.html) with [Canvas](../example/staging/crossing.html) for moving endpoints. |

For a chart or spatial model, keep the scale, labels and meaningful reference points consistent while the subject changes. Use exact values alongside the visible transformation when precision matters. For an original page, draw the data in any suitable DOM, SVG or canvas representation. Reserve the stable places and the changing region deliberately. Show the code at a readable scale and give the viewer the time needed to connect it to the result. A running demonstration is evidence about its actual source. An author-made model is an illustration of the documented mechanism.

### JavaScript on the scene clock

A page marked `<html data-sc-page>` can implement `window.renderAt(t, timeline)`. The callback receives scene playback time in seconds. A one-argument callback works too. Recalculate the visible state from `t` on each call so a direct seek and a rewind to the same instant give the same picture.

`timeline.duration` is in seconds. `timeline.moment(name)` returns the start and end of a speech moment or a scene event. Pass the bare name in JavaScript and use `data-at="@name"` for its start in HTML. A missing or ambiguous name is an error. For simultaneous actions use `timeline.active(t)` to find events in progress. The [staging guide](staging.md) covers event timing, local anchors, trajectories, camera moves and optional animation layers.

For an isolated model, [install Report](#choose-the-report-compiler). Before `DOMContentLoaded`, register `window.agenticReportIsland.on("sample", ({t, moments}) => draw(t, moments))`. The handler should finish drawing the requested state before returning or resolving its promise. A named `data-island-target` lets the model report its geometry without sharing its DOM. See [prepared scenes and subject observations](reference.md#prepared-scenes) for the observation API.

The callback needs no imports. With TypeScript, import the type `AuthoredPageTimeline` from `agentic-screencast/page`. This silent five-second example keeps both ends of a route visible. The marker holds at the destination after the third second.

```html
<!doctype html>
<html data-sc-page>
<svg width="800" height="400" viewBox="0 0 240 120" aria-label="Path from A to B">
  <path d="M20 50 H220" stroke="currentColor" />
  <text x="15" y="35">A</text><text x="215" y="35">B</text>
  <circle cy="50" cx="20" r="6" fill="teal" />
</svg>
<script>
  const svg = document.querySelector("svg");
  const stops = [15, 215].map(x => ({ x, y: 25, width: 10, height: 35 }));
  window.renderAt = (t, api) => {
    if (!api) return;
    const box = api.frame(stops, { width: 800, height: 400 }, 12);
    svg.setAttribute("viewBox", [box.x, box.y, box.width, box.height].join(" "));
    svg.querySelector("circle").setAttribute("cx", 20 + 200 * api.progress(t, 1, 3));
  };
</script>
</html>
```

`progress(t, "leave")` runs for the named beat or event. Give a second name to move between two starts. Numbers are seconds and a lone number runs to the end of the scene. The interval must increase. Use the fraction to seek your animation library directly. `frame(boxes, outputSize, padding, anchor)` fits all boxes with padding in source units. An optional `{x,y}` anchor fixes the centre. Reuse this crop for all states. `project(rect, crop, destination)` returns the clipped rectangle in destination coordinates or `null` outside. All rectangles have `x,y,width,height`. These helpers calculate geometry. They do not operate the camera or verify visibility.

Outside the stage, import `frameSubjects`, `projectRect` or `createPageTimeline` from the same package path. For a scene with events, pass its `timeline` from `visualScript` to `createPageTimeline` to reuse the resolved intervals. For your own clock use `createPageTimeline(duration, resolve)`. For take marks use a resolver returning one `{start, end}` per name in scene seconds after trimming and retiming. Return `undefined` for missing or duplicate marks. For live interaction use the capture API.

Open the [technical views examples](../example/technical-views/README.md) for copyable code and commands. The examples illustrate possible treatments. Select or mix them when they explain something the viewer needs to understand.

## Layered architecture and participant lanes

Choose `composition kind="layers"` for responsibility boundaries. Give each layer a named `scene-group` and place its components inside as objects. With automatic layout, layers stack and peers share each tier. Label cross-layer calls with their operation and payload.

Choose `composition kind="swimlane"` for a handoff between owners. Give each participant a named group and place its successive steps down that lane. Several lanes sit side by side where space permits. Use a labeled connection for a persistent relation. To demonstrate one actual transfer, bind a single transfer or trace to the corresponding event. Let the reader inspect the finished state at rest.

The Report example `examples/directed-change-event/technical-views/dispatch.md` shows the same queue and worker both ways. A Screencast report scene can select either composition by its ID.

## Shared scene time

Copy [linked.html](../example/pages/linked.html) next to `story.md`. Save this scenario and run `agentic-screencast frames story.md --strip --scene parcel --from 2 --to 3.5 --every 0.3`. The source stays at second two while the label crosses to the router. To see the same decision in code, copy [call.html](../example/pages/call.html) and replace the page name.

```md
# At the limit
audio: false
voice: {"engine":"stub"}

## parcel · page
page: linked.html
duration: 8
zoom: 1
spotFrom: none
fade: none
```

For a trusted `<html data-sc-page>` use `timeline.direct(t, phases, paint)` in `window.renderAt(t, timeline)` to set and check the page's active state. For a drawing that only needs state and source time, `timeline.phase(t, phases)` returns the same instant without touching the document or checking visible objects. Keep object IDs stable across episodes.

To retime the first leg in the Markdown, add `events: [{"id":"deliver","at":2,"duration":1}]` to the scene. Replace the script in your copy of `linked.html` with this two-phase variant. The second phase begins when delivery starts and runs to the end of the scene. Only the moving label takes its duration from the event.

```js
window.renderAt = (t, timeline) => {
  const { start, end } = timeline.moment("deliver")
  const phases = [
    { id: "request", at: 0, focus: "order", state: "Ready" },
    { id: "handoff", at: "deliver", focus: "router", sync: ["answer"],
      link: { from: "order", to: "router", value: "10 kg", duration: end - start },
      rate: 0, state: "Comparing weight" }
  ]
  timeline.direct(t, phases, ({ state, id }) => {
    const result = document.querySelector("output")
    result.dataset.scState = id
    result.textContent = state
  })
}
```

Name visible nodes with `data-sc-object`, here `order`, `router` and `answer`. Use a unique letter-led ID with letters, digits, dot, underscore or dash. Style `[data-sc-primary]` for the one leading focus. Declare `keep` for context and `still` for fixed landmarks. If a speech `@focus` or `@hold` is active, use the same leading element. Reserve enough space between endpoints for the moving label. A separate `data-sc-attention="active"` flags an independently active object for conflict detection. An object in `sync` must expose the current phase in `data-sc-state` from its actual state update. To reveal a panel only in particular phases list their IDs in `data-sc-show`. Avoid CSS that overrides hidden. Include an explicit `read` duration in seconds when the focus must stay still. The transfer label travels once between the measured endpoints. The line and label share the stage fade on entry and exit. On a standalone page the transfer sits above the content. Use `--sc-card-accent`, `--sc-card-bg` and `--sc-card-ink` to fit the palette.

Phase starts increase strictly from zero. A string resolves the start of a named speech moment or event. Each paint receives state, id, presentation time, elapsed seconds, progress, start, end and source seconds. Use `source` to repeat an earlier interval and `rate` for slow motion or a freeze. Otherwise the source clock continues from the preceding interval at normal speed. Use `source` for the recording and `t` for an explanation that should keep moving during a freeze. Several events can overlap within a single phase.

For a clipped plane with a stationary sibling use `views: { diagram: { x: 16, y: 0, scale: 1.1, move: 0.4 } }`. Put `data-sc-object="diagram"` on the inner plane. Translation uses CSS pixels from the top left. Omitted planes return home. Allow the camera to stop before reading. The declared read interval must fit between the end of local movement and the next phase, outside entrance and exit fades and the frames used by adjacent transitions. For a joint only its share of each side counts. For example, a 6.2 second page with a one second outgoing whip leaves only 0.2 seconds for a reader starting at second five. Extend the page, shorten the transition or move the explanation earlier. Check both the predicted and the measured timeline. Keep the ongoing position explicit in the next phase.

Use `build story.md --preflight` on trusted material to inspect the estimated directions without synthesis or export. This generates working files and runs pages and providers. The `pronunciation` list flags changed lines and lines with Latin letters or digits. Check the actual words with `speechPlan`. A normal build checks the measured page before encoding. The report includes `measuredDirections` and frame observations. The technical timeline lists phase changes and source time. Missing endpoints, detected obstruction, detached transfers and state mismatches block production. Obstruction checks sample five points per required object, including non-interactive opaque backgrounds and media boxes. The stage’s own fade is accounted for in reading time. Other opaque overlays are still checked during the fade. Transparent image regions can trigger a false alarm and small overlays or translucent paints may escape detection. Geometry, declared states and sampled timing cannot establish semantic correctness or guarantee every encoded pixel. Keep labels and diagnostic IDs free of secrets.

## Linked listings

Open [the call example](../example/pages/call.html) as an eight-second page in Screencast. The first shot asks which argument passes into the function. At two seconds, keep the second `kg` in `log(kg, route(kg))` while the parameter appears. Move the value to the new line, hold for the comparison, then fold the implementation down to its return. Change the input or compare two versions side by side using distinct panel and row IDs with the same initial values.

Give each panel a unique `data-sc-object`. Give each source line its own `data-sc-object` and a `data-sc-row` with the original line number. Keep syntax spans inside each row. Use the theme's `--code-kw`, `--code-fn` and related colours. Add this phase to `clock.direct` after the opening phase. Replace 2 with a named speech moment when narration owns the timing.

```js
{ id:"send", at:2, state:10, focus:"arg",
  listings:{order:{line:"call",expression:"kg",occurrence:2},
            router:{line:"arg",expression:"weight"}},
  link:{from:"call",to:"arg",value:"10",duration:1} }
```

Each panel can mark a range. Only the leading row takes focus. Keep the same cue in the next phase to retain an argument. Omit expression for the whole line. A repeated expression requires a one-based occurrence. To fold a panel, set `show:["result"]` alongside `line:"result"`. Omission opens all rows allowed by their own visibility and `data-sc-show`. Use stable IDs across phases and reserve the CSS highlight name `sc-linked`.

The timeline records UTF-16 offsets with an exclusive end. The observer checks actual highlight membership, token visibility, sampled geometry and minimum text box height in CSS pixels after transforms (default 16, configurable per cue via `minPixels`). A box cannot establish contrast or adequate reading time. Check those separately. For a single existing target use the usual hold instead.

## Compare takes by event

Use [the eight-second reconstruction](../example/pages/replay.html) to separate the initial action, a paused replay and half-speed explanation. The two inputs occur at seconds 1 and 3 of their own recordings. Align those events, keeping the response delays different. Compare the same input and environment and check whether instrumentation changes the delay. A reconstructed state only illustrates a mechanism. Use real observations for measured claims.

While capturing, register an application event when it occurs. For example, an application can record the following data in its own event handler.

```js
const {x,y,width,height} = button.getBoundingClientRect()
events.push({name:"apply", at:performance.timeOrigin+performance.now(),
  rect:[x/innerWidth,y/innerHeight,width/innerWidth,height/innerHeight]})
```

Read that browser array into `entries` and call `await take.events(entries)` before `finish()` or before returning from the `recordTake` callback. Keep a stable viewport and unique names. Use browser epoch milliseconds, a normalized visible box or no box, and no private data. Use `trimStart:false` when the initial state matters. Imported events must survive the cut. Names join ordinary marks in the sidecar, in seconds after trimming. The build never automatically re-records a take with imported events. Use a replay overlay. Repeating real input still needs authorization.

For local footage replace each section in the example with a muted preloaded video such as `<video muted preload="auto" data-sc-object="one" src="a.webm"></video>`. Keep each original object ID and `keep` entry. Use a local source supported by Chromium. From each sidecar copy only `marks`, `size`, `recordedSize`, `nativeScale` and `rects` into the corresponding log. Keep private script arguments and paths out of the page. Supply the actual duration. Remove reconstruction labels and label replays accurately. The common source time comes from `direct`. Pass it to `clock.take(source,track,output)` where track.at is the shared source second for track.anchor. Set `video.dataset.scTake=String(position.time)` on every seek. The stage pauses each source and waits for the requested time before sampling. The direction samples in the build report include element times. This cannot prove decoded frame contents.

Use position.age to trigger the overlay relative to track.mark (defaults to anchor). Position.box projects the recorded rectangle through a centred contain fit. Keep the overlay separate with pointer events disabled. A fixed rectangle describes the event instant only. Re-sample moving subjects. The encoder pads right and bottom. `capturePage` reads Chromium's pixel scale. If you supply `nativeScale` explicitly, use the browser's actual recording scale. `recordTake` supplies its launch scale. Older logs without recordedSize assume a file the size of the viewport. Verify those dimensions before using a box. Keep the chosen interval inside every source, including after pauses and slowdown.

Set both tracks' `anchor` to the name you actually imported, for example `"apply"`. Use the same `at` for both tracks and allow enough footage before the anchor. Replace the illustrative delays in the two article labels with verified observations or remove the numbers. For example, a click at second 1 in A and second 3 in B with `at:1` maps source second 2 to seconds 2 and 4 respectively. If the recordings contain different inputs, do not attribute their timing difference to the code alone.

Copy `replay.html` next to `story.md` and use this silent scenario. Run `agentic-screencast frames story.md --strip --every 0.5` to locate the held click and compare the two responses. For the export with the listed control frames run `agentic-screencast build story.md --out replay.mp4`.

```markdown
# Compare delays
audio: false
voice: {"engine":"stub"}

## replay · page
page: replay.html
duration: 8
zoom: 1
spotFrom: none
fade: none
stills: 0.5 | 2 | 3 | 5.5 | 7.5
```
