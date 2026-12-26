# Text on screen: subtitles, titles, lower thirds, callouts, stickers

Captions are a header field of the film:

captions: {"style":"karaoke","everywhere":true,"srt":true}

  bar       the plate at the bottom with the whole scene's line (default)
  subtitle  the current beat divided into short pieces
  karaoke   the same, with the spoken word highlighted
  none      keep speech out of the picture; srt can still write a subtitle file
Subtitles use white letters with a black outline and soft shadow by default,
without a plate. "look":"plate" uses the theme's dense --sc-sub-bg backing
to keep the text distinct over busy interfaces. The karaoke word takes the
theme's light accent. Both looks use the theme's subtitle
font. They are 64 px in a 1080p landscape frame and about 67 px in a
vertical one.
Subtitles show on video scenes; everywhere adds slides and pages, whose
text they would otherwise leave alone; srt writes film.srt beside the
MP4, each beat starting where its audio starts. Subtitles stay on while a
spotlight holds its subject — they are the words for viewers without sound —
and give way only to a card laid over them, for as long as it is visible.
"size": 1.25 makes subtitles 1.25 times larger (0.8 to 1.6). The frame and
.srt split each beat into pieces aiming for two lines. Slides reserve space
for enabled top or bottom subtitles. A caption-lines warning identifies a sampled
piece that occupied more than two lines.
"position": "top" puts the subtitles (or the bar) at the top of the safe zone
and "middle" in its middle; bottom is the default. A scene changes it for
itself with captions: top | middle | bottom | auto.
At the top, cards and titles set at the top stand below the subtitles and
slides keep the top band free; in the middle, nothing moves aside, so choose
it only over an empty part of the frame. "auto" lets the build choose per
scene. It ranks the bands using sampled image detail, measured subjects in
rendered scenes and camera areas in recordings. A clip is sampled twice a second
and a drawn scene once in its middle for image detail. The bottom is preferred
when subject clearance and detail allow it. The report lists each chosen band
as captionPlaces.
Source previews with frames, including --strip, use the bottom for auto.
The source check names subtitles at the top
together with a progress bar at the top (captions-top-progress). Karaoke
timing is an estimate: a beat's measured duration is shared between words in
proportion to their length — there is no speech recognition — so a new
voice or pace moves the highlight with the audio.

For [scene events](../../../docs/staging.md#overlap-voices) use text for
the line and caption for an independent display interval, shared group or
alternate wording. Set caption to false to keep that line out of the picture
and subtitle files while retaining the sound. For dialogue on a page use
everywhere: true. Active captions can appear together with the narrator.
Check the layout during the overlap and after either line ends.

Overlay primitives live in the same overlay object as cards and camera:

overlay: {"titles":[{"at":0.3,"text":"Built for speed","style":"slam"}],
  "lower":[{"at":3,"title":"Ada Lovelace","subtitle":"Engineer"}],
  "callouts":[{"at":7,"text":"The result lands here","target":"#result"}],
  "stickers":[{"at":7.4,"emoji":"🚀","target":"#result"},
              {"at":8,"text":"new","area":[0.6,0.2,0.2,0.1]},
              {"at":9,"image":"assets/party.gif","point":[0.8,0.3],"size":120}]}

titles.style: rise | slam | type | split, or any phrase style of slides.md
(text:). On a title rise and split keep their title meaning — rise
lifts the whole title, split brings its words in one by one — while in text:
and a card's reveal they are the phrase styles. The frame dims and blurs under a
title so it reads over a busy interface. position: center | top | bottom.
lower: a name plate at the bottom left or right (side) that slides in
blurred along its travel. callouts: a label
with an arrow whose end lies inside the subject (side: auto | left | right |
top | bottom picks where the label stands). Each callout must name exactly
one subject field: target is a CSS selector on a page; area is
[left,top,width,height] in frame fractions from 0 to 1; point is [x,y]
in frame fractions. A video callout uses area or point, since it has no
page element to select.
stickers: one of emoji, image (svg, png, jpg, webp; gif, webm or
animated png play frame by frame on scene time) or text (a badge);
motion: pop | float | spin. Every hold has a reading-time minimum, and the
text types in without moving a line.

Hand-drawn marks, glints and bursts ride with the subject under the camera:
  "marks":[{"at":2,"kind":"circle","target":"#total"},
           {"at":3,"kind":"arrow","target":"#save","from":[0.2,0.3]},
           {"at":4,"kind":"underline","target":"h1","draw":0.8,"color":"#ff5a1f"}]
    a pen stroke that draws itself along its path in draw seconds (an arrow's
    head only after its shaft): smooth, slightly uneven like a hand, thin at
    its ends and fuller in the middle; a circle goes a little past its start
    instead of closing on it. Without from an arrow comes in from the free side.
    A mark stays hold seconds (default 2.5) and fades; name a longer hold for a
    mark that must stand while the narration explains it.
    On a video scene "area":"@total" aims a mark, a loupe, a camera move or a
    spotlight at the element the take recorded with take.mark("total",
    locator), placed as the clip lies in the frame (fit, device); moments
    inside overlay ("at":"@saved") are marks too
  "glints":[{"at":5,"target":".card"}] — a band of light crosses the subject once
  "boops":[{"at":"b2","target":"#send","kind":"pop"}] — the element on the page
    jolts and springs back: pop, shake, jelly or nod; ties a cause to its effect;
    pulse makes it breathe — brighter and a little larger on each 1.2 s
    breath — for hold seconds (default 3): "press here", "listening"
  "pings":[{"at":1,"target":"#dot","hold":2}] — rings spread from the subject,
    like radar; also "area" or "point"
  "toasts":[{"at":1,"icon":"✅","title":"Build finished","body":"film.mp4 is
    ready","hold":4}] — notifications slide into the top-right corner, blurred
    along the slide; older ones step back and shrink, three stay visible; each
    toast's hold has a reading minimum, and a late one lengthens its scene
  "ease":"spring" — the entrance curve of the scene's titles, lower thirds,
    callouts, stickers and toasts: standard | emphasized | expressive |
    spring | bouncy (default: a strong ease-out); exits always accelerate
  "bursts":[{"at":6,"kind":"confetti","target":"#done","seed":3},
            {"at":6,"kind":"sparks","point":[0.5,0.4]}]
    confetti fly up, spin and fall; sparks streak out and fade within a
    second; the seed fixes the layout, so a rebuild gives the same frames
  "loupe":[{"at":2,"target":"#total","scale":2,"size":0.22,"hold":3,"place":"beside"}]
    a circle over the subject shows it magnified while the camera stands;
    on a clip name an area or a point; drawn in the pass that writes the
    scene, so the frame around the circle keeps its full quality. The whole
    subject stays inside the circle: the lens grows past size up to 0.6 of
    the frame's short side, then the magnification drops and the scene's
    "loupes" in the build report (or the source check, for an area) names it. The lens
    never leaves the frame; place is over (default, on the subject), beside
    (next to it, not covering it) or a frame corner: top-left, top-right,
    bottom-left, bottom-right. A vertical build of a landscape scenario
    draws the loupe over its subject in the reframed window, placed by
    where the window stands at the loupe's moment — start a loupe after the
    camera has settled, as the lens does not follow a moving window

Emoji anywhere in the film are drawn as images from the bundled Noto set
(assets/emoji), so they look the same on every machine. For an emoji the set
lacks, the build draws a neutral circle and warns with the download link;
put its Noto SVG into a folder and name it in the header:
emoji: {"dir":"emoji"}.

Film-wide layers are drawn over the joined film:

progress: {"position":"bottom","parts":true}
pip: {"file":"presenter.mp4","corner":"bottom-right","size":0.2}

progress draws a bar of elapsed time and the current part's name; a part
starts at any scene with a part: field; a film that names no part: at all
starts one at each slides.chapter, hero or titlecard scene (named by its
kicker or title). "label" places that name: edge puts it beside the
bar at the frame's edge, off the picture; zone puts it at the safe zone's
edge, where a feed's own handle and buttons do not cover it. A vertical or
square film in a feed (zone: platform) defaults to zone, every other film to
edge. At the zone's edge the name takes its own band: subtitles, cards and a
slide's bottom stand above it. In a vertical frame the name is at least 36 px
on 1080, the floor for secondary text on a phone. pip puts a video of the presenter in a circle; its sound is not mixed
in. While the camera pushes in, the circle shrinks to two thirds in its
corner and comes back after the move, so it does not compete with the
detail.
