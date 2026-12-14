# Timed overlays and tutorial camera for page and video scenes

Add one JSON object on a single scenario line:

## demo · video
file: captures/real-run.mp4
overlay: {"pointer":[{"at":0.2,"x":0.2,"y":0.5},{"at":1.5,"x":0.7,"y":0.5,"click":true}],"cards":[{"at":0.4,"title":"Follow the real run","body":"One idea at a time.","position":"bottom-right"}]}

Every at is seconds of the scene or a moment of the narration, as in a
spotlight: "b2" (the second beat begins), "b2+0.5", "b2.end-1" (a second
before its speech ends), "40%" of the scene — {"at":"b2+0.5","text":"Box"}.
A beat anchor follows the words when the voice or its pace changes, where
seconds go stale; the source check places it by an estimate, the build by the measured
speech. On a take, "@mark" names a moment of the recording.

Pointer points are ordered by at; x/y are fractions of the final
frame from 0 to 1. The pointer eases between points along a slight arc, as
a hand moves a mouse, the arc bending to alternate sides. click:true draws a
0.65-second ripple at that point; it does not click the underlying UI.
For real UI actions, use capture.md instead. A manual
pointer on imported footage is only a graphic annotation, not synchronized
interaction. On a page or a slide the pointer can also handle the page:
  "magnet":".button" on a point — the element leans towards the pointer (a
    quarter of the distance) while it is within an eighth of the frame, the
    pull of a button before the press
  "drag":"#card" on a point — the pointer picks the element up there and
    carries it to the next point, where it stays; lifted in flight, the
    cursor pressed. The last point has nowhere to carry to

Actions make the page answer a press without its own script — the page is a
snapshot or a slide, so its scripts do not run on the film's clock:
overlay: {"actions":[{"at":"b2","target":"#autosave","kind":"toggle","glide":".knob"},
  {"at":"b3","target":"#tab-details","kind":"tab"},
  {"at":"b4","target":"#menu","kind":"open"},
  {"at":"b5","target":"#list","kind":"reorder","order":[3,1,2]}]}
  toggle   a checkbox or radio flips its checked state; another element flips
           aria-pressed or aria-checked; class also flips that class
  tab      the tab gets aria-selected and the class active (or class), its
           siblings lose them, and panels named by aria-controls swap
  open     a details element opens; another gets aria-expanded and the class
           open (or class), and the panel named by aria-controls shows
  close    the same, closing
  class    flips the named class — any change your page's CSS knows
  reorder  the target's children take the new order (numbers from 1)
glide names elements that travel to their new places over 0.6 s on a spring
instead of jumping (the FLIP technique); reorder glides the children by
itself. The state at any second is rebuilt from the page's own state, so a
frame taken from the middle equals the same frame of a full build. Put a
pointer click on the same moment: the press and its effect land together.

  "torch":[{"at":"b2","hold":3,"size":0.25}] — the frame darkens in the
    theme's dimming colour and a circle of light, size a share of the frame
    width, follows the pointer: exploring a dark or dense interface
  "thinking":[{"at":"b2","hold":1.6,"target":"#answer","text":"Thinking…","lines":3}]
    — "AI is thinking": a sheen runs along the line and skeleton bars
    shimmer; laid over target it hides the answer from the scene's start until
    it leaves, so the answer appears in its place (over an area nothing is hidden); without one it stands as a
    card in the middle of the frame. lines 0–5 (default 3), hold from 0.6 s

Cards support position: corners, center, or near-focus; reveal:"type" and
motion:"rise"|"pop"|"glide"|"fly". enter/exit are seconds; hold is optional and
its minimum grows with text and typing time. Leave 0.35 seconds between cards.
motion:"fly" with from:"left"|"right"|"top"|"bottom" brings the card in from
beyond that edge, overshoots, settles, and leaves the same way, blurred
along its travel while it moves fast; from is accepted only with fly.

For a held explanation, freezeAt selects a real frame of a video clip:

## detail · video
file: captures/real-run.mp4
freezeAt: 5
overlay: {"camera":[{"at":0.8,"move":1.1,"hold":3,"return":1.1,"area":[0.3,0.2,0.35,0.3],"scale":1.7}],"cards":[{"at":1.5,"title":"The result is here","body":"This changed because of the action.","position":"near-focus","reveal":"type"}]}

camera.area is [left, top, width, height] in 0–1 fractions. For a
saved page scene, camera.target can name a CSS selector instead. Camera
moves are time-derived, deterministic under seek, and must not overlap:
hold is at least 0.8 s, move and return 0.35–4 s, and 0.35 s lies between
one move's return and the next move (a spotlight compiles to moves too).
On a static page a slow camera move is what keeps the shot alive.
On a video scene the camera also moves over running footage without
freezeAt: the highlight and its dimming ride under the zoom, while cards
and the caption stay screen-sized above it, and the bottom caption plate
(captions style bar) fades while the camera leads; subtitles stay, and give
way only to a card laid over them. For a running or frozen device shot, camera
areas are clip fractions. Otherwise they are fitted frame fractions.
Numeric overlay marks stay in frame fractions. Named areas use the
recorded placement. Fully cropped named targets are unavailable. Low-contrast rejection requires a brightness measurement from FFmpeg.

Slow motion is a separate field of a video scene, because it retimes the
clip itself rather than drawing over it:

## landing · video
file: captures/real-run.mp4
speed: [{"from":4.2,"to":6.0,"rate":0.5}]

from/to are seconds of the clip the scene plays: of the whole source, or —
when the scene cuts a piece with its own from/to — counted from that piece's
start (a scene with from: 30 slows its 31st second with "from":1). rate is
playback speed: 0.5 is half speed, 2 is double. Spans are ordered, must not
overlap, must stay inside the piece (the source check names one that does not:
speed-range), and rate is limited to 0.2–4 — beyond that a shot stops reading
as motion. The scene grows by exactly the time the stretch gains, and the
retimed clip is cached, so an unchanged scene is not re-encoded.

A slowed stretch repeats source frames: at rate 0.5 every frame shows twice
and motion steps. interpolate draws the missing frames — true or "motion"
estimates movement between source frames (slow to build, smooth), "blend"
cross-fades neighbours (quick, softer). ramp glides the rate from 1 to rate
over that many source seconds at the start and back at the end, so the
shot eases into slow motion instead of jumping into it (at most half the
span):
speed: [{"from":3.1,"to":4.6,"rate":0.3,"ramp":0.4,"interpolate":true}]

A step {"at":…,"hold":…} stops time inside the same shot: the source
second at is held for hold seconds (0.5–12) of the finished film, then the
clip goes on. Spans and holds share one ordered list:

speed: [{"from":1.0,"to":2.5,"rate":0.5},{"at":4.0,"hold":3}]

For narration before an action, hold the clip's first frame at 0 for the
measured introductory beat, then let the recorded action play. Leave the
clip at its normal speed when the spoken line and visible action should run
together. A changed voice or line needs the hold checked against the final
audio. Automatic zoom and cursor follow use retimed capture events when speed changes.

Why time stops inside the shot rather than in a scene of its own:
docs/film-craft.md, rule 17.

Spotlight: the whole move in one line. Instead of placing a camera move,
a card and a retiming by hand, name the subject and the beat:

## result · page
page: pages/app.html
spotlight: #result @ b2 | #chart @ b3

The camera eases in (a smootherstep curve, no jolt), everything else dims,
and it holds until the end of that beat or until the next spotlight — then
it travels straight to the next subject without going back to the overview,
which is how a camera crosses a wide canvas. Anchors are beats of the
narration, so a new voice or pace moves the focus with the words. The
object form adds options:

spotlight: [{"target":"#result","at":"b2","until":"b3","scale":1.8,
  "shape":"circle","blur":6,"desaturate":true,
  "card":{"title":"The route keeps its reason","body":"Shown beside the choice."}}]

A chain may mix the two forms — the short one for a plain focus, an object
for the one that needs options:
spotlight: #n1 @ b1 | {"target":"#n2","at":"b2","scale":1} | #n3 @ b3

On a video scene name an area and optionally slow or stop the clip while
the camera holds: {"area":[0.3,0.2,0.3,0.3],"at":"b2","slow":0.4} or
"slow":"stop". On a slide, el3 names the slide's third block in reading order,
counting its heading (the heading block, its kicker and its title come
first), so prefer the part's own selector — slides.md lists them. blur
and desaturate work on pages and slides; on video the rest only dims. A
card is placed beside the subject and lives inside the focus window; the
hold grows until it can be read. keep:true on a focus stays pushed in until
the next focus or the end of the scene instead of returning to the overview
— a slow push-in that lands and holds. "style":"gentle" (a slow move and
return for a calm explanation) or "snappy" (quick, for a trailer or a short)
sets the camera's pace in one word; a named move wins. overlay.camera takes
the same keep, shape, blur, desaturate, ring, dim and style fields for
hand-written moves.

A film push-in has no interface frame around its subject: "ring":false drops
the coloured frame, and "dim" sets how much of the theme's dimming falls
around the subject (0 none, 0.5 half, 1 the theme's; default 1); with keep:true
it lands and holds:
{"target":"#hero","at":"b1","ring":false,"dim":0,"scale":1.4,"keep":true}
"scale":1 is the opposite case — a highlight without a push-in: the frame
stays still at its full size, the rest dims and the ring stands around the
subject; the whole screen stays in view:
{"target":"#send","at":"b2","scale":1}
A subject wider than the frame — a table row, a line of a diagram, above all
in a vertical film — is read with "pan":true: the camera pushes in until its
text is legible (up to ×3 by the subject's height, or the scale you name)
and moves along it from its first word to its last during the hold:
{"target":"#failed-row","at":"b2","pan":true}

The push-in keeps its subject whole: the subject is what the element shows,
its overflowing children included (a badge over a card's corner), and the
ring goes around all of it. Without scale it is ×1.65, lowered so the
subject with its margin takes at most 0.9 of the frame; in a vertical
build of a landscape scenario it fits the subject into the window instead,
up to ×3, so a narrow subject's text reads on a phone. A named scale is
kept as written; if the subject does not fit at it, the source check names an area and
the build report names a CSS target (the scene's "pushes"). A round
spotlight ("shape":"circle") is drawn around the subject's rectangle, so
its corners stay in the light.

motionBlur: true in the header blends 6 sub-frames on every frame where the
camera moves on a slide or a page (motionBlur: {"samples":8,"shutter":0.6} to
tune); held frames stay sharp and byte-identical. A push-in over a clip is
blurred the same way: the camera is computed on sub-frames of each frame of
the clip and they are blended, so the camera's motion blurs and a held
frame stays as sharp as without it.

A push-in over a live take recorded with recordTake is performed by the
browser on a re-recording of the take (capture.md): text stays sharp at
any scale. Over any other clip the build moves a sub-pixel window across the
video: smooth, but small text in a strong push-in is softer, so record such
a clip large.

Hits on any scene — a slide, a page or a clip:
flash: b2 | 1.5s
shake: [{"at":"b2","length":0.4,"strength":1.5}]
rgb: m16
flash lights the whole frame in the scene theme's flash colour (--tr-flash)
at its anchor and lets it die out over length (default 0.35 s, strength 0.85
of full light); shake jolts the frame in two directions and settles over
length (default 0.35 s; strength 1 moves it 1.5% of the frame width), zooming
in just enough that no edge shows; rgb splits the colour channels — one
slides right and another left by 1.2% of the frame width at strength 1 — and
brings them back together over length (default 0.3 s). Anchors are the scene's: b2, b2.end+0.3,
40%, 1.5s — or a music beat of the film, m16, when the header's music has a
tempo, so the hit lands in the rhythm rather than in the speech. All three are drawn in one pass over the joined film, so they look the
same on a slide and on captured footage; the build report lists them under
hits. Put a sound on the same anchor (sfx) — a hit without one reads as a
glitch.
