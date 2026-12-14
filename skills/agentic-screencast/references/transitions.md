# Transitions: a real cut between moving frames of two scenes

## reveal · page
page: pages/app.html
transition: cube 0.8

A transition leads FROM the previous scene INTO this one. Write a kind, a
kind and seconds (0.2–2), or an object:
transition: {"kind":"whip","duration":0.6,"sound":"audio/whoosh.ogg","snap":"music"}

The scenes overlap by the transition's length: the next scene starts that
much earlier, so the film gets shorter by it — except leak, which lays its
light over the last frames of one scene and the first of the next and keeps
the film's length. The outgoing scene keeps a
silent tail at least as long as the transition, so no word ends under the
next picture, and no fade to black is drawn on that edge. Frames are mixed
by a WebGL shader in the rendering browser; if WebGL is unavailable the
build falls back to ffmpeg and says so in its report
(transitions[].renderer). The light of wipe, mask, melt and leak, the shade
of turning faces and the fill between them come from the theme of the
incoming scene. Without WebGL, leak keeps its theme-coloured light over the
same frames without overlapping scenes; other kinds use ffmpeg xfade.
transitions[].at is the first transition frame, including the frames before
the seam for leak. Merged names are refused with the one to write:
dissolve is dots, zoom-blur is zoom, flash is leak, ripple is melt, iris is
mask (without an element). sound plays an accent just before the cut; snap
"music" lengthens the outgoing scene so the cut lands on a music beat: the
middle of the transition, where the eye sees the change, is placed two frames
before the beat, which reads as on the beat (a pre-hit).

push and whip take a direction — where the outgoing scene goes: left
(default), right, up or down: transition: push 0.6 up, or
{"kind":"whip","direction":"right"}. Keep one axis through a sequence: the
viewer reads it as one camera travelling. zoom flies the camera into a point
of the outgoing scene and lands in the next one: {"kind":"zoom","at":"0.7 0.3"}
(fractions of the frame) or {"kind":"zoom","element":".feat:nth-child(2)"} —
the centre of that element at the end of a drawn scene, found by the build.
mask grows the next scene out of an element of the outgoing one — a button
opening into the screen it leads to: {"kind":"mask","element":"#open"}
opens a window from that element's rectangle to the whole frame, and
{"kind":"mask","at":"0.7 0.3"} from a small square around a point.

flow: auto in the film header gives every seam without its own transition a
connected one instead of two fades, so the film runs as one stream: the
next scene pushes the previous one along one axis (sideways in a wide
frame, up in a tall one, like a feed), a new part whips on the same axis,
the camera flies (zoom) into a chapter or the outro, and a trailer card or
title card slams in on a hard cut. Pieces of one take joined edge to edge stay a plain join, and a
scene's own transition always wins — name morph where two scenes share an
element.

Kinds:
  whip       a whip pan: the frame streaks along its direction (left by default) and lands on the next scene
  zoom       the camera flies into a point of the first scene (at, or a named element) and lands in the next one
  wipe       an angled soft-edged wipe with a light seam
  cube       a 3D cube turns: the first scene swings away on one face, the next arrives on the other
  flip       the frame flips like a card around its vertical axis
  glitch     a digital glitch: colour channels split and slices jump before the cut
  dip        the first scene sinks into a colour (black by default, any with color), the next rises out of it
  push       the next scene pushes the first one out along its direction (left by default), both slightly scaled with depth
  melt       the first scene melts and runs down in uneven drips, uncovering the next one
  leak       a warm light leak sweeps across the cut; the scenes do not overlap, so the film keeps its length
  clock      a clock hand sweeps round from twelve and uncovers the next scene behind it
  curl       the page curls from its bottom-right corner and turns over, the next scene lies beneath
  tiles      the next scene assembles tile by tile: each tile flips over in its own turn
  blur       a dissolve through soft focus: the first scene blurs out and the next one sharpens into place
  mask       an element of the first scene (element) opens like a window and the next scene grows out of it to fill the frame; without an element a glowing circle opens from a point (at, the centre by default)
  dots       the next scene appears through a grid of dots that grow from nothing and merge into the whole frame
  pixelate   the first scene breaks into ever larger pixels, the next one comes back into focus out of them

A shared element moves between two drawn scenes (slides or pages):
transition: {"kind":"morph","element":"#total","duration":1}
The element — present in both scenes under the same selector — travels in one
piece on a slight arc, blurred in flight, from its place in the first scene to its place in the second and
takes the second look halfway through, so different text layouts do not
double while the background dissolves under it. Exactly one visible match
is selected in each scene, even when a hidden view repeats its selector;
the build renders both scenes' frames with and without it to do so. Without
WebGL it becomes a plain crossfade, and the report says ffmpeg.
Any CSS selector works. On generated slides the number of slides.number is
.huge, a counter's value .ctr-v (.ctr:nth-child(2) .ctr-v for the second),
a title h1, a chart's bars .chart-bar, a code window .code-win.

A hard cut joins two scenes edge to edge, with no overlap and no fade on
either side of the seam — the cut of a trailer or of a beat that must land:
transition: cut
transition: {"kind":"cut","sound":"sfx/hit.wav","snap":"music"}
A dip sinks the picture into a colour and brings the next scene out of it,
holding the colour for a moment in the middle — the dip to black before a
title, or to white on an impact. The colour is the incoming theme's fade
colour unless named: transition: dip 0.6 white, or {"kind":"dip","color":"#ffd27a"}.

Without a transition every scene fades in and out through its own fades
(about 0.3 s). fade on a scene changes them: fade: none drops both, fade: 0.1
sets both, fade: {"in":0,"out":0.6} sets each. A cut drops the two fades at
its seam by itself.

dots and pixelate break the frame into pieces and shred text mid-cut. Which
kinds suit which film: docs/film-craft.md, rule 52. See also sound.md.
