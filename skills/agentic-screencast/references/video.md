# Scenes, the build and its checks: what each command does

Use this file for page, clip and Report fields. For intent and permission see SKILL.md.
Scene kinds come from providers: slides.<kind> (slides.chapter opens a
film or a part; slides.md lists them all), page (a saved
or self-contained HTML page), report (a page agentic-report builds from its
Markdown source), video (a finished clip or a live take — capture.md).
See [the atlas](../../../docs/atlas.md) for fields. Use a regular scene for
[parallel events](../../../docs/staging.md#schedule-events), including local
recordings and captions. [Motion scenes](../../../docs/cinematic.md) have
their own cue syntax. Both can appear in the same Markdown file.

  report  report: page.md — a report, presentation or landing written for
          agentic-report, rebuilt from its source for every scene, so the
          film shows the latest edit. All report scenes need agentic-report
          >=1.0.0 and the Node version it requires. For the packaged examples,
          contractVersion: 2 or isolated model timing via sample, install
          Agentic Report 1.1.0 in the film project (includes extensions/compare-cases)
          or use its single-file HTML as a page. See docs/directed-scenes.md. The
          camera frames its blocks by id (#section-id) or
          [data-review-target=…]; target, mustRead, zoom, spotFrom and focus
          work as on a page. The page keeps its own motion: its data-type
          and data-at mean agentic-report's roles, not typing. The scene
          builds the page without its top bar and what opens from it
          (topbar, review, schemeToggle, themeSwitcher: false) unless the
          report's metadata names those keys itself. The compiler reads the
          original source without modifying it, preserving its block targets
          across identical scene builds. In a composition, bN anchors bind
          reveal, focus, connect, trace, copy, transfer, replace, compare,
          camera and annotate to measured narration. Groups and slots
          preserve stable context.
          Frame a specific [data-composition-id="..."] with zoom: 1
          and spotFrom: none so object actions carry the explanation.
          Put @hold formula :: count >= 20 and @with test large for 1.5s
          on separate lines in the same narration paragraph. The expression
          stays fixed. Both other data-scene-target objects must remain
          in view through this beat, for at least 1.5 seconds.
          A composition target fits the whole stage with room for captions;
          surrounding page prose is kept outside the filmed picture.
          docs/directed-scenes.md gives complete recipes and existing effects.

  page    page: file.html; optional pageVertical: file.vertical.html replaces
          that page in a vertical build (pageVertical.en for an English film).
          A selected portrait file is required and also used by frames and
          the recorder preview. target: a CSS selector the camera and the frame
          check use; mustRead: a selector whose text the frame check must
          find readable;
          zoom: 1.2 enlarges the whole page for the scene; spotFrom: 2.5
          starts its spot of light at that second; focus: selector @ anchor
          | … moves the spot from subject to subject with the words while
          the frame stands. A page without narration needs duration. The page's own CSS animations, Web
          Animations and requestAnimationFrame loops run on the scene's
          clock — the build seeks them to every frame's time — so a page you
          write is the way to an effect the tool lacks, and the source check does not
          call such a page still. The layer reads data-at, data-type and
          data-kinetic only on a page marked <html data-sc-page>; another
          tool's page keeps its own meaning of those names, and the source check names an
          unmarked page that uses them (page-unmarked); a data-kinetic merged into
      another style is named with the one to write (page-retired). To draw by the
          narration, define
          window.renderAt(t) in the page: the build calls it with the
          scene's second before every frame. data-at on any element names
          its moment in the anchors of the speech (b2, b2+0.3, b3.end); the
          layer turns it into seconds when the scene mounts, so renderAt
          reads plain numbers:
            <html data-sc-page> …
            <li data-at="b2">Voice</li><li data-at="b3+0.4">Frames</li>
            <script>window.renderAt = (t) => {
              for (const e of document.querySelectorAll("[data-at]"))
                e.style.opacity = Math.min(1, Math.max(0, (t - e.dataset.at) / 0.4));
            };</script>
          A new voice or pace moves every element with its words.
          data-draw on an SVG shape (or on an svg holding shapes) draws its
          stroke like a pen from its data-at over the named seconds
          (data-draw="1.5"; empty — 1.2 s): a diagram line, an arrow, a
          signature. data-morph="M… (the second shape)" on an SVG path
          flows it into that shape over 0.9 s from its data-at; draw both
          shapes with the same commands and number of points. data-beam on
          an SVG shape runs a glowing segment an eighth of its length along
          it from its data-at, one lap in the named seconds (empty — 2 s):
          data flowing along a link. Typed text (data-type, a card's
          reveal: type, typed titles and callouts) comes in at the uneven
          pace of a hand — a pause after a space, a longer one after a comma
          and a full stop — and still ends when an even pace would.
          To compare clips side by side, use timeline.direct and timeline.take.
          On each seek set data-sc-take on each muted preloaded local video to
          its source second. Keep both video objects visible in the phase.
          See Compare takes by event in docs/directed-scenes.md and
          example/pages/replay.html. Ordinary video elements run independently.
  video   file: clip; from/to cut a piece (seconds or @marks, and every
          clip second of the scene then counts from from); fit: contain
          (default: whole clip, bars of the theme's letterbox colour) or
          cover [x y] (fill the frame, keep the point x y of the clip, 0.5 0.5
          the centre). freezeAt holds one real frame. speed retimes the clip
          (overlay.md). Without narration, duration can cut the clip or hold
          its last frame. A later event, caption or attached sound can extend
          the scene. Check the cut after changing the speed. A recording mark
          follows the footage while a numeric event stays at its playback second.
          device puts it in a browser or phone frame or a plain framed
          window (slides.md).

When an interface detail needs orientation, establish the viewport or a
recognizable landmark before focusing on it. docs/directed-scenes.md maps this into
worked scenes with camera and animation effects.

On a marked page, `window.renderAt(t, timeline)` can also read
`timeline.moment("flight")` and `timeline.active(t)`. Use `data-at="@flight"`
for a named event's start. For moving contacts, reactions and layers
compare the [HTML](../../../example/staging/route.html) and
[Canvas](../../../example/staging/crossing.html) versions of one
[scenario](../../../example/staging/story.md). An event by itself
supplies timing. The page decides what to draw.

For a [silent cut](../../../docs/staging.md#cut-two-clips), set `audio: false`
and put two video scenes in order. No page script or genre is required.
Inspect trusted material before export with `agentic-screencast frames story.md --strip`.
The [strip](../../../docs/staging.md#inspect-the-strip) shows sampled frames
and sound cues. Build the whole film with agentic-screencast build story.md --out film.mp4.
The compact result identifies the detailed report next to the file.
  build story.md --check   preview the frame, scenes and voice without synthesis
  build story.md --preflight   load trusted pages and providers, generate working
      files and check estimated timing, focus and layout without speech or export.
      See docs/directed-scenes.md under Shared scene time and Linked listings.
  build --source story.md --out film.mp4   the whole film; scenes that did
      not change come from the cache (a page scene's key covers the page and
      the files it links by relative path: images, styles, scripts, fonts)
  build --source story.md --only scene-id  one scene, the same segment it has
      in the film (no transitions, no stills)
  build --keys-only                        voice every beat (a network engine
      charges for it) and print each beat's synthesis text, key and length,
      without drawing frames. It does not record camera moves. When a retake is pending, use estimatedDuration only as a forecast. An unknown segment key or cache result is null.
  build --narration spoken|silent         check the requested sound before
      generation. Silent needs the stub and exports without an audio stream.
  build --lang ru | --format vertical      a translation, a vertical cut of a
      landscape scenario (vertical.md)
The full report beside the film is <film>.report.json. It contains each scene's start and end, beats,
events in scene seconds, stills, marks, audio, audit, warnings and timing. audit compares decoded
video frames and final audio/video durations with the scene timeline, and
WebVTT chapter cues with the named parts. Its issues have stable codes and
measured values. Use --details for progress logs. A peak above
-1 dBTP after AAC correction fails the build.
AGENTIC_SCREENCAST_DEBUG=1 adds the stack. The header's frame (width,
height, fps, scale) and encode (crf, preset, pix, audio bitrate) set the
picture and its quality; changing either rebuilds every scene (docs/atlas.md).
