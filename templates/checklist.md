# Film checklist

Optional prompts for the author. Keep the items that matter for this commission. Review them when making decisions. A build does not read or enforce this file.

## 1. Brief

- [ ] The brief names the audience and records the decisions that matter to this film and their sources.

## 2. Evidence

- [ ] Source material supports the claims. Illustrative content is identifiable. The audience sees the decisive result and any important qualification.

## 3. Story and content authority

- [ ] A viewer without the brief can follow the first turn and each change of direction. The film covers the requested ideas. The pacing distinguishes a continuing action from a change of subject where that matters. The ending delivers what the opening led the viewer to expect. Spoken text fits the intended voice.
- [ ] The outline is settled. Record the approved parent plan for delegated work or the applicable standalone agreement.

## 4. Material

- [ ] Takes recorded with `recordTake` in their scene's theme and scheme, each with its `.marks.json` and its
      frame budget, by a script that still runs from its folder (the build re-runs it for a sharp
      push-in); cursor path and clicks cover both sides of any page navigation;
      downloaded files credited.

## 5. Scenario

For a change of visual subject inside a sentence, compare the spoken parts and authored actions in `visualScript`. A held view is suitable while it still shows the mechanism being explained.

- [ ] `agentic-screencast build --check story.md` (and `--lang`, `--format` for each built format) has no blocking findings; its timing/motion advisories and each sign in its `cliches` is a
      decision you can name; scenes with a moment that must be right have `stills:`.
- [ ] Staging and motion serve the scene's viewer question (docs/directing.md, docs/combinations.md):
      coordinated actions have one understandable focus, causal changes arrive in the intended order,
      transitions express the scenes' relation, and holds allow orientation and reading. Genre recipes
      are options to adapt. Interface scenes establish where a detail belongs when its location matters. Report scenes show the relevant change with the compiler suited to the material (docs/directed-scenes.md). Technical speech uses
      a dictionary or complete spoken variants while preserving identifiers, captions and semantic
      cue anchors (docs/pronunciation.md); preview with `speechPlan` from `agentic-screencast/compiler` when needed.

## 6. Draft

- [ ] If a draft was needed, check it before production. When the current full build already provides the required observations, record that evidence here. No extra stub build is required to close this item.

## 7. Final

- [ ] The production build and delivery checks passed for the current source, voice and export. The report confirms each required focus or hold and lists the actual audio, caption, stream and size measurements. Diagnose discrepancies using source and JSON. Compare the local review timeline with the assignment. Separate observed gaps from missing evidence and state any limits on review.

## 8. Handoff after the checks

Run the build result against the final file and its full build report. A failing check keeps the file local for repair. Report the blocker. After all checks pass, the parent workflow owns delivery for a delegated film. For a standalone film, use the authorized destination and keep the delivery confirmation separately. A delivery receipt is never an input to the build result.

## Techniques

- Cinematic events — check the named subject and the action, with `animatic` for the joins.
- Joint hold — keep the cause and outcome in view through the explanation with `@hold` and `@with`.
- Page delivery — pick a useful poster and one visible rendition of captions. Return the complete `web` directory.

Read docs/atlas.md to check the available fields.
Use docs/knowledge.md to find directing, combinations and the original research; these are references, not extra boxes.

- Spotlight: push-in, dim, circle, blur, desaturate, card, slow or stop, a film push-in without a frame (`ring: false`, `dim`) — `spotlight`, `references/overlay.md`
- Camera moves by hand, their pace (`style`), motion blur — `overlay.camera`, `motionBlur`, `references/overlay.md`
- Retiming a clip: slow motion (drawn frames, a speed ramp), stopped time — `speed` with `interpolate`, `ramp`, `hold`, `references/overlay.md`
- Trimming a take or a downloaded clip into several scenes — video `from` / `to` with `@marks`, `agentic-screencast sheet` to pick the pieces, `references/capture.md`
- A clip of another shape filling the frame — video `fit: cover [x y]`, `docs/atlas.md video`
- Freezing a real frame — `freezeAt`, `references/overlay.md`
- Loupe over a detail — `overlay.loupe`, `references/text.md`
- Hand-drawn marks, glints, bursts; on a take aimed at a recorded element (`"area":"@name"`) — `overlay.marks`, `glints`, `bursts`, `references/text.md`
- Impacts: a flash of light, a camera shake, the colour channels splitting — `flash`, `shake`, `rgb`, `references/overlay.md`
- Cards (corner, near the focus, flying in) — `overlay.cards`, spotlight `card`, `references/overlay.md`
- Titles, lower thirds, callouts, stickers (emoji, image, GIF, badge) — `overlay.titles`, `lower`, `callouts`, `stickers`, `references/text.md`
- Kinetic text on slides and titles (glitch, beat, aurora, sparkle, swarm, split-flap, arc and more; fast styles smear along their path), a word marked, circled or struck out in a title, a liquid word swap, a picture in the letters — `text:`, `style`, `reveal`, `==word==`, `swap`, `fill`, `references/slides.md`
- Slide kinds: chapter, compare, chain, number, quote, hero, steps, features, timeline, counter, chart, beforeafter, parallax, perspective, code, photo, shot, outro, card, titlecard, wall, cloud, shell — `slides.<kind>`, `docs/atlas.md`
- Item entrances, content placement by height, camera drift, live backgrounds — `enter`, `align`, `move`, `background`, `references/slides.md`
- Live capture: clicks (and their effect), typing, keys, ranges, drags, cards, focus during the take, clicks through a layer — `recordTake`, `take.*`, `references/capture.md`
- Zoom to actions and follow the cursor, device frame — `autoZoom` with `follow` (`references/capture.md`), `device` (`references/slides.md`)
- Saved pages and interface snapshots — `page`, `agentic-screencast snapshot`, `references/video.md`
- Reports rebuilt from original Markdown: ready diagram-code, pipeline, before-after, overview-detail and ownership compositions; stable groups/slots and reveal/focus/connect/trace/copy/transfer/replace/compare/camera/annotate cues on measured speech — `report`, `target`, `docs/directed-scenes.md`, docs/directed-scenes.md
- Transitions: WebGL kinds, shared-element morph, hard cut, dip into a colour, push or whip with a direction, zoom into an element, a mask out of an element or a glowing circle from a point, a page curl, a light leak that keeps the length, a scene's own fades — `transition`, `fade`, `references/transitions.md`
- A continuous film: every seam connected instead of fades — `flow: auto`, `references/transitions.md`, docs/motion-design.md "A continuous film"
- Camera and life on slides: dolly, pan, 3D orbit, hand-held camera; living, jolting, bouncing, fanning and 3D entrances with motion blur; waves, stagger, curves and the scene's pace; a light on the border; hits on music beats — `move`, `alive`, `enter`, `wave`, `stagger`, `ease`, `pace`, `glow`, `flash`/`shake`/`rgb` with `m16`, `references/slides.md`
- Captions: bottom plate, subtitles or karaoke, outline or plate look, size, `.srt`, at the top or in the middle where the lower frame carries the subject — `captions` (header and scene), `references/text.md`
- Progress bar with parts, presenter in a circle — `progress`, `pip`, `references/text.md`
- Living kinds and effects: strip, deck, orbit, icon cloud, chat, 3D ring, globe or flat map, working terminal, wall of screens, exploded view, bento grid, bar chart race, sparklines, a line drawing itself, a beam running along a link, rotating word, toasts, boops, pings — `slides.marquee`, `slides.stack`, `slides.orbit`, `slides.cloud`, `slides.chat`, `slides.carousel`, `slides.globe`, `slides.shell`, `slides.wall`, `slides.layers`, `slides.bento`, `type: race`, `spark`, `data-draw`, `data-beam`, `overlay.toasts`, `overlay.boops`, `overlay.pings`, `references/slides.md`, docs/motion-design.md
- The page answering the pointer: a toggle, a tab, a menu, a reorder gliding into place, a drag, a magnet before the press, "AI is thinking" over the answer's place, a torch following the cursor — `overlay.actions`, pointer `magnet` and `drag`, `overlay.thinking`, `overlay.torch`, `references/overlay.md`
- Composition recipes: the opening, an AI answer, a setting that changes the product, the proving number, an ecosystem, a developer tool, the trailer hook, what is new — docs/motion-design.md "Composition recipes"
- Theme with its fonts and its light or dark scheme, a scene in another theme, brand theme, film look — `theme`, `scheme`, `theme --from`, `look`, `references/themes.md`
- Music, a track per part or a music stop, accents (a hit before the voice: `speechAt`), loudness, a film without sound — `music` (header and scene), `sfx`, `loudness`, `audio: false`, `references/sound.md`
- Voice agreed with the owner (or settled by the request): an engine built into the tool, the owner's own voice, or silent; drafts on `stub`; a system voice (`say`) only with the owner's explicit permission — `voice`, `agentic-screencast record`, `references/voice.md`, docs/workflows.md, Voice and permissions
- Interface overview or a recognizable landmark when viewers need to locate a detail. Automatic portrait overview for pages and capture takes — `docs/directed-scenes.md`, example/interface-overview
- Vertical and square films: choose margins for where the film is watched; reflow a `page` with `pageVertical` or use `pan` along a wide subject, then check measured legibility and caption clearance in the delivery data (`legibility` in the build report) — `format`, `zone`, `--format`, `references/vertical.md`, `docs/vertical-video.md`
- Several languages — `.ru` fields, `[ru]` blocks, `--lang`, `references/vertical.md`
- Control frames — `stills`, `references/vertical.md`
- Web page output, a GIF for a README or chat — `agentic-screencast web` (`--gif`), `references/web.md`

## Film-craft rules — consult; the ones this film leans on are named in `brief.md`

<!-- film-craft rules -->

For a contracted voice-over or silent export, pass the same `--narration spoken|silent` to build. Spoken mode checks a measured sample of each source beat against the encoded mix. The receipt gives its engine, position, level and correlation. A stub, inaudible sample or unrelated soundtrack fails the build result. This measures signal presence, not pronunciation.

For scenes explaining code, verify syntax colours with --code-style on build. Verify the spoken emphasis independently with its named focus target.
