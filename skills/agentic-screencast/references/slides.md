# Slides that move: kinds, live backgrounds, camera drift, device frames

## open · slides.hero
kicker: Agentic Screencast
title: Films that explain themselves
body: One scenario file, real footage, honest checks.
duration: 5

Each kind is a scene header slides.<kind>. The classic five: chapter
(title, body), compare (left, right), chain (nodes, back; once every node
stands, a pulse of light runs from node to node), quote (parts; a large
quote mark in the accent, the source as a label, the words typing in at the
uneven pace of the one answering) and number
(value or values, label, tags); docs/atlas.md shows how to write each.
Beyond them the full-frame kinds are:

  passage   body: a short reading with optional title and image.
            Keep a silent page on screen with duration. To split longer
            text into timed pages, use [named passages](../../../docs/staging.md#share-markdown)
            and check the breaks in the strip.

  hero      headline rising word by word; body, optional image behind;
            fill: picture.png pours the picture into the letters of the
            headline, drifting slowly inside them — the name "made of" the
            product; take a picture of strong colour without small text: a
            light screenshot turns the letters pale and its words show as
            fragments inside them
  steps     items: Title :: text | …  — lit one by one with the narration
  features  items: 🚀 Title :: text | …  — two to six cards flipping in
  timeline  items: 2024 :: text | …  — a line that draws itself to each stop,
            a glowing head leading it
  counter   values: 1,240 :: label | 98% :: label — odometer digits, % ring;
            spark: 3 5 4 8 12 | 90 94 98 draws a small line under each value
            (a series per value) that ends in a flash: "and it is growing"
  beforeafter  image: old.png, after: new.png, labels: Before | After,
            split: 0.8 0.2 — two states in one frame, before left of a
            divider that travels across, after right of it
  parallax  image: screen.png, panels: 0.1 0.2 0.4 0.3 @ 1 | 0.5 0.6 0.4 0.3 @ 0.3
            — panels cut from the screenshot hang at their depth (1 nearest)
            over the dimmed original; the near ones move more
  perspective  image: screen.png, body — the screenshot on a screen in
            perspective drawn with WebGL: the camera orbits, a glint crosses,
            a reflection lies below; the build report says renderer: webgl,
            and without WebGL the page shows the flat screenshot
  chart     data: sales.csv (label,value per line), type: bar | line,
            peak: max | a row number | a label — bars grow, a line draws
            itself left to right, the peak lights up; data.ru: for a translation.
            type: race runs a bar chart race over a CSV «name,2020,2021,…» —
            2–40 periods, 2–16 rows — the bars re-sort as the periods pass,
            "who leads over time"
  code      code: a\nb or file: snippet.ts, lines: 3-14, highlight: 5 7-8
            (line numbers of the file, as shown in the gutter; .ln:nth-child(n)
            counts the shown lines from the first of lines:),
            cps: 40 (default: typing ends before the second beat, where the
            narration names a line, or by two thirds of the scene), name: shown
            in the tab
  photo     image: pic.jpg, point: 0.6 0.4, push: 1 1.16 — slow push-in
  shot      image: screen.png, device: browser app.example.com | phone | frame —
            a screenshot in a frame floating in 3D; a tall one scrolls
  outro     title, body, cta, url — the closing card; with image, a short
            line over the frame of the result, which is how a film ends
            (film craft 65)
  card      title: Zero mercy — a trailer card: one to three words sized to
            span the frame, slamming in with a flash, a shake, a sheen over
            metal letters and rising sparks; kicker is a small line above.
            Pair it with transition: cut and a hit in sfx on the scene
  titlecard title: The last / pâté, kicker: This autumn, body: Coming soon —
            the film's title in spaced capitals of the theme's accent with a
            sheen, revealed from a blur, a flare across the frame; " / " breaks
            the title into lines; the body is a date or a place, also set in
            capitals, so a command or an address (case matters) belongs in a
            slides.outro or the narration instead

Living kinds keep moving while the voice speaks:
  marquee   items: 🟣 Notes | 🟢 Photos | …, rows: 2, speed: 110 — an endless
            strip of logos or short labels, the second row the other way;
            "many use it and the list goes on"
  stack     items: ⭐ Title :: text | … — a deck of cards; on each item's
            moment the top card flies off and the deck springs forward
  orbit     items: 🟣 Notes | … — icons circling the kicker and title in the
            middle, one orbit up to six, two beyond (the outer one reversed)
  chat      items: you :: question | Agent :: answer | … — bubbles pop in turn
            (you, user, me on the right); before each answer a sheen runs across
            "Thinking…" over skeleton bars
  carousel  items: 🎬 Title :: text | … — cards standing in a real 3D ring that
            turns to each card on its moment; the front card is bright with
            an accent edge, the side ones fade back
  globe     items: Berlin :: 52.5 13.4 | Tokyo :: 35.7 139.7 | … — a WebGL
            globe of dots; arcs fly from the first city to the others in
            turn and ping where they land, the city's name beside it; map:
            flat lays the same dots, arcs and pings on a flat map that does
            not turn — global, yet every city readable at once
  layers    image: screen.png, panels: 0.1 0.2 0.4 0.3 @ 1 | … — an exploded
            view: the panels lift off the screenshot to their depth while
            the camera tilts round the stack, and settle back flat by the end
  bento     items: 🚀 Title :: text | … — a bento grid, the first cell large
            and the last ones wide so the grid closes, each tilting in from depth
  wall      images: a.png | b.png | c.png | … (three or more) — a wall of
            screenshots tilted in 3D, its four columns sliding past each
            other, the title over it: "the product is big, many screens"
  cloud     items: 🟣 Notes | 🟢 Photos | … — labels on a turning sphere,
            the near ones large and bright, the far ones small, dim and soft:
            everything around the product, in depth
  shell     items: $ npm test :: ✔ 302 passed | ✔ build ready, name: zsh —
            a terminal that works: a command types itself after the prompt,
            a spinner turns while it runs, then its output appears (the part
            after ::); an item without $ is an output line; ✔ lines take the
            theme's success colour and ✘ lines its failure colour; the lines
            scroll up when they do not fit; a line wider than the window is
            cut at its edge, so shorten a long real line with … rather than
            rewording it. A command types at the pace of a
            hand and faster when its block would not finish before the next
            one; give each command its own beat moment (at:) so it lands with
            the words that name it. A | inside an item (a pipe in a command)
            is written \|
A title may rotate a word: title: Built for {teams|agents|you} — each word
holds 2.2 s, the next rises from below, and the line stops on the last;
swap: morph makes the words flow into each other like a liquid instead.
A title may mark a word as a pen would once the title stands: ==word== lays a
marker stroke under it, ((word)) circles it by hand, ~~word~~ strikes it out
— the key word, or "the old way". The marks draw one after another, 0.7 s
after the title appears; part names and subtitles read the title without them,
and so does a title assembled by a phrase style (text:), which shows its words
without the marks.
When to use each: docs/motion-design.md, "Effect vocabulary".

Items appear one by one: each on its own beat when the speech has enough beats, otherwise at an even pace across the speech, unless at: names moments.
text: the phrase style of the headline and body — rise | spin | fly | slide | zoom | bounce | glitch | beat | aurora | sparkle | swarm | drop | wave | split | flip | blur | swirl | flap | arc
— assembles them word by word or letter by letter on the scene's time,
every unit already in its final place, so lines never re-wrap. Titles and a
card's reveal take the same styles (text.md). By words: rise, spin, fly,
slide, zoom, bounce (fast ones smear along their path); glitch — words
enter jerking sideways with the theme's two accents split apart, and glitch
again for an instant every 2.6 s; beat — one word on each beat of the film's
music (music.bpm, found in the file when not named; 120 per minute without
music), and the phrase twitches on every later beat; aurora — words rise and
a gradient of the two accents flows through the letters; sparkle — words rise
and small stars flash around the phrase; swarm — thousands of dots fly in from
all around and settle into the letters, then the text stands. By letters:
drop, wave, split, flip, blur, swirl; flap — each letter clicks through
characters like a split-flap board and stops on its own (decoding, an update,
a departure); arc — the letters take their places on an arc and stay curved.
Names merged into another by meaning are refused with the name to write:
scramble is flap, shuffle is fly.
enter: how the items come in — rise | word | left | right | pop | wipe |
track | line | tilt | zoom | fade | spin | fly | swing | jolt | flip3d |
tilt3d | mask | bounce | fan (each kind has its own default); several
names, enter: pop flip3d rise, are handed to the items in turn. rise comes
up from a light haze and settles; jolt
slams in with overshoot and a dying tremor; flip3d and tilt3d are real 3D
turns from depth; mask raises a line from under its own lower edge; bounce
drops an item that bounces like a ball, each bounce lower; fan opens a group
like a hand of cards from one point below. Fast entrances carry motion blur
along their direction, as a camera shutter would; parts of feature, bento,
step, counter and timeline cards follow their card a frame or two late.
Merged names are refused with the one to write: lift is rise, unfold is
wipe, drop is bounce, flip is flip3d.
Choreography and life of the items, on any kind:
  wave: start | center | edges | random — the order the items come in; their
        moments stay the speech's, only who takes each one changes
  stagger: 0.12 — seconds between items, from the first item's moment
  ease: standard | emphasized | expressive | spring | bouncy — the curve of
        every entrance; with it, larger elements also take longer, as mass does
  alive: wiggle | float | jitter | pulse — motion after the entrance: a small
        rocking, a slow float, a hand-drawn boil (12 changes a second), or a
        breath that swells each item a little every 1.2 s; without it an item
        only breathes by a point and a half
  pace: calm | brisk | snap — the scene's tempo: every entrance takes 1.4×,
        0.7× or 0.45× its time; calm for a solemn line, snap for a trailer
  glow: border — a light runs round the border of cards (features, stack,
        bento, chips) every four seconds
Feature cards and the stack stand in 3D and turn slowly towards the light.
A slide fits its content between the top of the frame, the subtitle band and
the part label, shrinking it down to 72%; what still does not fit is named
in the build report (the scene's "overflow", in grid points). To see progress logs add --details.
split such a slide into two scenes or shorten its items.
align: top | center | bottom | fill places the content by height: under
the head, in the middle between the head and the rule, just above the rule,
or spread over the whole height. A vertical or square frame centres by
default, so a short slide leaves no empty third above the subtitles.
move: drift | push | still | dolly | pan | orbit3d | handheld sets the
whole-frame camera: drift is a slow orbit with the background moving less
than the foreground; dolly a strong push-in that starts slow, rushes and
settles; pan a sideways travel across the scene; orbit3d a real 3D tilt
that swings round the frame; handheld a living hand-held camera (layered
tremor without repetition). Shakes on a hit are the scene's shake. count: off
keeps a number from rolling. background: grid | aurora | waves | particles |
bokeh | rays | lamp | meteors | flicker | beams | warp | vortex | none
overrides the theme's live background (mesh is aurora and spotlight is lamp
now — the parser names them): rays fan light down
from the top; lamp lights a bar over the title and opens a cone of light
below it in the first 1.6 s; meteors streak across a starry sky; flicker is a
grid of cells lighting up in their own rhythms with rare sparks; beams run
light along curved paths (flow, data, AI); warp flies through stars out of
the centre; vortex draws particles along spirals into the middle (a call to
action). WebGL backgrounds fall back to grid and
mark the page when WebGL is missing.
Aiming a spotlight, a mark or a loupe at a part of a slide takes the part's
own selector: compare .cols > :nth-child(1) (left) and (2) (right); chain
.node, the accented one .node.acc, the third .chain > :nth-child(3) .node;
steps .steps li:nth-of-type(2) .step; features .feat:nth-child(2); bento
.bento-cell:nth-child(2); timeline .tl-item:nth-child(2); counter
.ctr:nth-child(2) and its figure .ctr .ctr-v; number .huge; chart
.chart-bar or .chart-col:nth-child(3); code .ln:nth-child(7) (line 7),
.ln.hl (the highlighted lines), .code-win (the window); shell
.term-block:nth-child(2) (the second command with its output); chat
.bubble; quote .quote; cloud .cloud; orbit .orb. The title is h1, the kicker
.kicker. A target of a line that is typed must be typed when the focus
arrives: code finishes typing before the second beat by itself.

Every slide carries an ambient layer of its own — a breathing glow, a
drifting grid, a travelling sheen — items keep a faint float after they
appear, and held cards breathe; all of it is a function of scene time, so a
frame taken from the middle equals the same frame of a full build. That
layer is faint on purpose and does not count as motion: a slide holding
three seconds with nothing new is reported as a still stretch (still-stretch).
Keep intentional orientation and reading holds; otherwise develop the event
with its next item, a focus, a camera move or a shorter shot.

The classic kinds now enter with meaning: compared columns slide in from
their sides, chain nodes pop and arrows draw, quotes wipe in, numbers roll.

A captured clip gets the same frame: device: browser app.example.com on a
video scene puts the clip into the screen of a browser window (or phone);
device: frame sets it on the theme's background as a plain window with a
margin, round corners and a shadow. Camera areas of such a scene are
fractions of the clip, not the frame.

Images are embedded into the generated page, so replacing a picture under
the same name rebuilds the scene. See: themes.md (backgrounds, brand
colours, film look), docs/atlas.md (every field of every kind).
