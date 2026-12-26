# Vertical and square films, and the agent's helpers

# My short
format: vertical

One header line makes a 9:16 film at 1080×1920, 30 fps — the one master every
feed takes (format: square → 1080×1080, 30 fps; frame: still overrides size
and fps). The format carries the platforms'
safe zone — Reels, TikTok and Shorts draw their own buttons and caption over
the video — and everything readable is laid out inside it: slides reflow into
a portrait column, captions, subtitles, cards, titles, lower thirds,
callouts, stickers, the presenter circle and chapter labels sit in the zone
with phone-sized type. See docs/vertical-video.md for the numbers.

zone: says where the film is watched. platform (the default) keeps clear the
feed's buttons, 65 px on the left and 180 px on the right of a 1080 px frame;
plain is for a film watched outside a feed — in a messenger, on a page, by
colleagues on a phone — with even margins (65 px at the sides). Either way
subtitles, the caption, titles and a centred card stand in the middle of the
FRAME: under platform their width is the band around the centre that stays
inside the zone, so a line is shorter than under plain.

A landscape film made vertical without a rewrite:
  agentic-screencast build story.md --format vertical --out short.mp4
Slides are drawn anew in portrait. A page keeps its landscape viewport at
full density: the opening camera fits the complete screen into the tall frame,
then smoothly enters the spotlight's detail path. The overview holds at least
the smaller of 1.2 seconds and a fifth of the scene, and waits for a later first
focus; travel takes up to 0.9 seconds, bounded by a fifth of the scene. Without
focus a capture stays in its full view. The source clock and opening actions
are unchanged. A frozen frame uses this same page-camera path.
pageVertical: pages/phone.html instead renders that HTML directly in the
portrait viewport; a missing selected file fails. Establish its complete
native screen before details as well.
Reframed capture takes identified by .marks.json or autoZoom use the opening
full view too. Then autoZoom enlarges a small action and follow:"cursor" holds
its subject until the pointer reaches it, before following the pointer out of
the central zone. Ordinary unmarked supplied clips keep their existing crop
path; establish an unmarked UI recording with contain/device or an explicit
whole-screen opening. Captions, titles and cards are laid out again inside
the vertical safe zone; a card near focus moves to the top. Letterbox bars
from look are left out and the report says so; a device clip is re-laid.
The `frames` command uses the final portrait viewport or window for converted
pages, frozen clips and capture. Inspect a portrait edit before export with
`agentic-screencast frames story.md --format vertical --strip --inspect`.
Check the marked subjects and captions against the safe zone during both
the overview and the move. With --timing-from the command reads the
corresponding frame of the verified export. Explicit scale multiplies that window rather
than fitting its target; omit it for the target-fit default, or use pan/loupe.
See docs/directed-scenes.md and example/interface-overview for whole → travel → detail
and Report mechanisms timed to narration, without added checking gates.

Use a language suffix on a field and [ru] above translated narration. Keep named cues. Preserve beat count for numbered anchors. --lang ru selects the variant. A page or clip that
shows an interface needs its own translated file: page.ru: page.ru.html,
pageVertical.ru: page.vertical.ru.html, file.ru: take.ru.webm.

## Personal starter settings

`new` reads choices from `~/.config/agentic-screencast/defaults.json` into the new film. The optional JSON fields are `lang`, `format`, `zone`, `captions` and `voice`. Use the same values as in a film header, with [voice settings](voice.md) and captions as objects. Keep secrets out of this file. Builds use the saved choices. If a custom OpenAI voice ID is selected here, the film references this file by an opaque profile fingerprint. Keep the matching voice available. See [personal voices](voice.md#personal-openai-profile).

For example, save `{"lang":"en","format":"vertical","zone":"plain","captions":{"style":"subtitle","everywhere":true},"voice":{"engine":"stub"}}` in that file. These values apply to regular, cinematic and title starters. Choose a different language explicitly when adapting the sample text.

Use `--lang`, `--format`, `--zone`, `--captions-json` or `--voice-json` to replace individual fields when creating a film. Use `--no-defaults` or set `AGENTIC_SCREENCAST_NO_DEFAULTS=1` for the original templates. For an ordinary phone outside a feed, use `vertical` and `plain`. To disable visible subtitles and the subtitle file, set `captions` to `{"style":"none","everywhere":false,"srt":false}`. Run `agentic-screencast build story.md --check` before synthesis.

## Helpers that save a full build

  agentic-screencast new --title "Night mail" --format vertical --zone platform
      one title scene with no genre. Add --cinematic for a staged HTML title.
  agentic-screencast new reel [--format vertical] [--out story.md]
      a genre skeleton (pitch, product-demo, trailer, explainer, release,
      reel) with its pages. With no personal settings, the voice is the free
      stub. With --format vertical or square the template sets zone: platform (the
      brief decides where the film is watched) and the phone pace, cps 13
  agentic-screencast frames story.md --strip [--scene id | --except id]
      [--from 1 --to 3 --every 0.2] [--inspect] [--compare before.json] [--out after.png]
      [Scene samples and cues](../../../docs/staging.md#inspect-the-strip)
      before export. Window times are film seconds or scene seconds with --scene.
      Use --at or --timing-from separately. --strip shows the two sides of a
      transition separately and lists sound cues without playing audio.
  agentic-screencast frames --source story.md [--at 0.8|80%|2.4s|b2+0.5|@name|intro|action|result|outro] [--scene id | --except id]
      [--timing-from film.mp4]
      one frame per scene on a labelled sheet, or one still with --scene;
      --except omits one scene from the sheet. The two flags cannot be combined.
      A bare number in --at is a share of the scene (0.8 = 80%), seconds take
      an s (2.4s). A bare number in stills: is seconds.
      @name selects a single named moment, event or take mark. Use
      @flight.end for the end of a scene event. In a cinematic
      scene, intro, action, result and outro select planned events.
      --timing-from uses measured times for either form.
      For a preview from the source, the command measures WAV events and
      available recorded narration beats in scenes with events. Other beats
      use text estimates. For a moving clip, the preview applies from/to,
      speed and spotlight.slow. Use --timing-from for the exported frame.
      For freezeAt, build and frames use the same rules to prepare the
      clip and camera window. A named freeze follows a moment in the take.
      A numeric freeze selects a second in the prepared clip. With speech
      anchors in spotlight.slow, estimated and measured timing can therefore
      select different frames for a numeric freeze. When speed or spotlight.slow changes the
      clip, source is a second in the prepared clip and sourceTimebase is
      "retimed-clip". Fractional trim marks and --at seconds work in both formats.
      With --timing-from, keep the full build report next to the MP4.
      The command verifies the source and export, then extracts the measured
      frame from the final film, including transitions and film-wide layers.
      A drawn scene with a flat empty band a third of its height or more is
      listed in "empty" (film craft 58).
  agentic-screencast sheet clip.mp4 [--count 12 | --every 2] [--from 5 --to 20]
      a contact sheet of a raw clip with the second of every frame, to pick
      the pieces (from/to) of downloaded or recorded material before writing
      the scenario; the JSON lists the frames and their seconds. On the
      finished film, sheets can help inspect the exported frames alongside the delivery report.
  stills: b2+0.3 :: the card is readable | 80% | @done   (a scene field)
      control frames of the finished film: a moment named like the rest of
      the scenario — a beat (b2, b2+0.3, b2.end-0.5), a share of the scene
      (80%), seconds (1.5) or a take's mark (@done) — and after :: what to
      check there (a note cannot contain |). Text a note quotes in «…» or
      "…" must be visible in that frame — on the page, in the subtitles,
      cards or titles; the build reads the frame and names a still whose
      quote is missing (still-note). A video scene's own picture and the
      text inside an image (a screenshot on a slide) are not read, only
      the text drawn on the page and the layer over it: quote only that. bN.end is the end of that
      beat's speech; a share counts the whole scene, its outgoing transition
      included. every 1s (0.25–10 s) samples the scene at that step from its
      start, for what happens between named moments — a page change in the
      middle of a shot. The build writes them to
      <film>.stills/ (a whole-film build; --only leaves them) and lists them in
      its report ("stills": scene, moment, time, note, file) for human preview. Naming stills
      does not re-render a scene. The report also gives every take's marks
      in the trimmed clip, retimed scene and final film ("marks": scene,
      mark, clip, local, film). Use local for frame selection. It also names the
      paths of the subtitle and chapter files ("srt", "chaptersFile").
      A normal build returns a compact status and paths. Open the JSON report
      beside the export for full details, or use --details for report output
      and progress logs. Treat those details as private. Report fields include "out", "duration", "scenes" (per scene:
      "start" and "end" in the film, transitions' overlaps included,
      "nativePortrait" for a page selected through pageVertical,
      "legibility" — the smallest text of each focus's subject at the
      middle of its hold, in frame pixels, against the floor of the film's
      shape: 48 px on the short side of 1080 for a vertical or square film
      (a phone), 28 px for a landscape one (a screen), with warnings for subjects below that floor,
      "cached", "frames", "overflow" of a slide that does not fit, the
      "spotlights", "pushes" and "loupes" as placed, "cut" — lines of a
      focus target the frame cuts — "small" — lines of
      a built-in slide in a vertical frame under the 36 px floor for
      secondary text — "renderer"), "beats"
      (each beat's start in the film), "stills", "marks", "srt",
      "chapters", "audio" (music and its spans, accents, final AAC loudness
      and true peak), "audit" (expected and encoded stream lengths, decoded
      frames, chapter cues and coded issues),
      "hits" (flashes and shakes), "transitions",
      "timing" (where the build spent its time), "segments" (each scene's
      cached clip and its checksum), "warnings" (findings per scene: a
      push-in that crops its subject (push-crop), a lowered loupe
      (loupe-scale), a subtitle that took more than two lines (caption-lines), page
      text past the feed's safe zone (safe-zone), an empty band a third of
      the frame (empty-area), small focus text (legibility), a focus arriving on
      an element not on screen yet (focus-unseen), small page text
      in a vertical film (small), cut lines (cut), overflowing slides
      (overflow), a stretch standing still three seconds (still-stretch),
      flashing more than three times a second (flashing), clicks of a take
      after the speech ends (silent-action), a still in a scene's fade
      (still-in-fade), a feed film's dark first frame (loop-start); and the
      file's audit and muxer issues). Adjacent pieces of one take join edge
      to edge without a fade, and a feed film's first scene opens and its
      last scene ends without one, unless the scene names fade.
      A finding here and in the source check is {rule, id, message, hint}: id names the
      check, rule the knowledge-base rule behind it (FC-58 is rule 58 of
      docs/film-craft.md, VA-5 step 5 of "Checking a licence and writing
      the credit" in docs/visual-assets.md — read it for why and how), hint
      what to change. Timing/count observations can add advisory: true;
      interpret those for reading, rhythm and coordinated motion.
  agentic-screencast snapshot screens.json out-dir
      saves interface screens as self-contained pages to use as page scenes
      (the config names the URLs and states; see docs/reference.md).
Build checks the selected format. Detailed findings have a rule id, scene, message and hint.
      A finding can flag a card that appears
      while the caption runs (two-text-layers), a crowded static caption
      bar (overloaded-line), a word longer than
      one subtitle line — a path, a variable (long-word), narrated scenes
      showing no subtitles, drawn ones without captions.everywhere
      (no-subtitles), flash, shake or rgb in a scene with no sfx, transition
      sound or music to sound them (silent-hits), a page that stands still
      (still-scene), a page using the layer's attributes without the
      <html data-sc-page> mark (page-unmarked), a scene over 25 s
      (long-scene), a top title over an
      interface (title-over-interface), a transition on the first scene
      (first-transition), focuses whose camera moves collide, estimated
      from the beats (spotlight-collision), a focus held over a still clip
      for more than 2 s (still-hold), a typed field too fast to read for
      its duration (typing-too-fast), a take recorded in another theme
      (take-theme), a push-in that crops its area (push-crop), a loupe that
      must lower its magnification (loupe-scale), a speed that runs past
      the piece a video scene shows (speed-range: speed seconds count from
      the piece's from, not from the source), subtitles and the progress
      bar both at the top (captions-top-progress), a clip enlarged more
      than 1.25× to fill the frame (take-small), a piece of a take that
      runs past a mark the scene does not name — the next shot
      (piece-crosses-mark), a flat empty third of a clip's frame in more
      than 30% of its frames (empty-area), an abrupt screen change inside
      a take's piece where it has no mark (scene-jump), a number, counter or
      chart slide whose note names no source and date (number-source), a
      theme that dims unspoken karaoke words under 4.5:1 on the plate
      (karaoke-contrast), two lead movements at once — a camera push over
      a slide's own move (push, dolly, pan, orbit3d, handheld) or a title
      flying in while the camera moves (motion-stack), a push-in faster
      than ln(scale) per 1.2 s that makes viewers queasy (harsh-push),
      a music or sound file with no line in
      assets/CREDITS.md beside the scenario (uncredited), and with --lang the visible fields a translation
      left out (untranslated).
      A scenario that does not parse — an unknown field or value, or a name
      merged into another (text: scramble, which says to write flap) —
      blocks the operation. Correct the reported locations and repeat the same build.
      still-hold, still-scene, long-scene, still-stretch, motion-stack and
      harsh-push are advisory observations, not proof of a bad film. They
      remain visible but do not fail technical checks. An actual cut, crop,
      absent subject, invalid cue or stream mismatch remains blocking.
      build --check previews settings and scenes. Read findings when present.
      For actual running time use duration from the completed film. A stub
      estimates speech timing. The visual-design guide explains when grain,
      decorative backgrounds, repeated entrances or flashes can distract.
      Judge their purpose in context.

Long fields may span lines:
  code: |              items: |               overlay: {"cards":[
    line one             - One :: first         {"at":1,"title":"Saved"}
    line two             - Two :: second      ]}
A typo in a field or a header name gets "did you mean «title»?".
