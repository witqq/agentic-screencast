# Named looks: one word in the header styles the whole film

# My film
theme: calm-paper

A theme sets the palette, the type pairing, backgrounds, card and caption
shapes for slides AND for the overlay drawn on captured footage, so the
film cannot end up with a caption from one palette and a card from another.
Shipped themes:

  neutral      the default look: grey paper, ink, one ochre accent, no live
               background — a film nobody styled wears no fashion
               Literata titles, Onest text and subtitles, Martian Mono code
  frost        stone and graphite, two colours and one material; colour is
               left to statuses and the lit karaoke word (steel)
               Onest titles, IBM Plex Sans text and subtitles, Geist Mono code
  midnight     night ink, one blue signal, steel for the kickers
               Geologica titles, IBM Plex Sans text and subtitles, JetBrains Mono
  calm-paper   warm paper and one clay accent — a long explanation read like
               a document, not a product film
               Playfair titles, Literata text, Golos Text subtitles, PT Mono code
  daylight     a bright product page, cobalt signal, petrol kickers
               Onest titles, Golos Text text and subtitles, Geist Mono code
  noir         near-black, cold grey text, one restrained amber accent
               Cormorant Garamond titles in spaced capitals, Jost text, PT Mono
  aurora       deep blue night, one mint signal, sand for the kickers; calm
               research — light Raleway titles, Commissioner text, Victor Mono
  ember        warm near-black, one orange signal, warm grey kickers; launches
               Oswald titles in capitals, Rubik text, JetBrains Mono code
  blueprint    drafting blue, cyan and signal yellow, a quiet drafting grid
               Tektur titles, Fira Sans text, Martian Mono code
  synthwave    for example, games and music — violet night, neon magenta and
               cyan, capital kickers; Unbounded titles, Exo 2 text, JetBrains Mono
  terminal     a developer console: graphite, one green prompt, amber labels
               and marks, sharp corners; Martian Mono titles, JetBrains Mono
               text and code, Onest subtitles
  blockbuster  for example, an action parody — black, chrome titles in
               Roman capitals, gold and fire, sparks; Forum titles (in the
               spirit of Trajan, the poster font), Oswald text, Fira Sans
               subtitles, JetBrains Mono code

Every theme but blockbuster has a light and a dark scheme: scheme: light or
scheme: dark in the header picks it for every named theme of the film (a
scene can name its own with theme: {"preset":"noir","scheme":"dark"}, and a
live take with recordTake's theme: {"preset":…,"scheme":…}). Without it each
theme wears its default: neutral, frost, calm-paper and daylight are light,
the others dark; blockbuster is dark only, and scheme: light with it is a parse
error. The role colours of both schemes (background, surfaces, text, borders,
the accents, the statuses) come from one palette file shared with
agentic-report (assets/palettes/shared-palettes.json, docs/theme-tokens.md), so
a film and a report page in the same theme and scheme wear the same colours.

Every theme but the two genre ones has one accent: plates, card edges and the
lower-third bar are that one colour, and the second colour is a quiet one for
kickers and labels. The genre themes keep their two neon or metal colours on
purpose, for the film whose genre they are; blueprint (blue and signal yellow)
and terminal (green prompt, amber labels) are two-colour by design.

Which theme, background and film look suit a film, and which of them read as
generated clichés: docs/visual-design.md.

The fonts ship with the tool (assets/fonts: 24 open-licence families, Latin
and Cyrillic), so a film renders with the same letters on every machine and
without network. A theme names them in --display (titles), --sans (text and
cards), --mono (code) and --sub-font (subtitles, with --sub-weight): every
theme has its own subtitle face, a sans of medium or semibold weight with full
Cyrillic, chosen for its mood. --display-weight, --display-tracking (added to
each title's own spacing, and never tighter than -0.025em in total, so words do
not fuse) and --display-case (none | uppercase) shape the titles;
--kicker-case (none by default, uppercase in the genre themes) and
--kicker-tracking shape the small line over a title. To use another bundled family, name it in the header:
theme: {"preset":"midnight","--display":"'Unbounded', sans-serif"}.
The bundled families: Geologica, IBM Plex Sans, JetBrains Mono, Playfair,
Literata, PT Mono, Unbounded, Exo 2, Press Start 2P, Cormorant Garamond, Jost,
Raleway, Commissioner, Victor Mono, Manrope, Golos Text, Geist Mono, Oswald,
Rubik, Tektur, Fira Sans, Martian Mono, Forum, Onest. A font outside the set falls back to
whatever the machine has.

One part of a film can wear another theme: theme: on a scene takes the same
values as in the header and paints that scene's slides and its overlay
(subtitles, titles, cards); a page scene keeps its own HTML, and its :root
receives the theme's tokens, so a page you write can wear the film's look with
var(--bg), var(--ink), var(--acc), var(--sans) and the rest. A named theme
(theme: daylight) is taken whole; bare variables (theme: {"--acc":"#ff5a1f"})
go over the film's theme. The progress bar, the part label and the
presenter circle run across scenes and wear the theme of the scene under
them, so a light scene in a dark film gets a light label.

A theme also names the live background of slides (--bg-motion) and its
strength (--bg-intensity); a slide scene overrides it with background:
(slides.md).

Brand colours: agentic-screencast theme --from logo.png [--base neutral]
reads the two dominant colours of a logo or screenshot (or --colors
"#ff5a1f,#1f6fff") and prints a theme line to paste into the header. The
first colour becomes the one accent, shifted in lightness until it reads on
the base background; the second is muted towards grey for kickers and labels,
and without one the base theme's quiet colour stays.

Film look: look: cinematic | vintage | soft | mono | trailer, or JSON
{"grade":"teal-orange","grain":0.3,"vignette":0.4,"bars":2.39}. It grades,
vignettes and grains the finished film in one pass; grain is seeded, so a
rebuild gives the same file. bars (letterbox) need a landscape frame: the
bars join the safe zone, so captions, cards and slide content sit between
them; a vertical or square film with bars is a parse error. Grain costs file size: film grain does not
compress, so grain 0.15 makes the file three to four times larger and
0.4 about seven; keep it low for the web or leave it out.

Point edits stay possible: theme: {"preset":"noir","--acc":"#7aa2ff"} keeps
the preset and replaces one variable. In the header a bare object without
"preset" is a whole theme of your own and must write every token below — a
missing one is a parse error that lists it; on a scene a bare object goes over
the film's theme. An unknown name is a parse error listing the available ones,
not a silent fallback. Colours that ffmpeg and the shaders read (progress bar,
rings, letterbox, confetti, sparks, transitions, screen glint) are written as
#rrggbb or #rrggbbaa. A film without a theme wears neutral.
Change --bg and change --card and --node with it: a dark preset's cards
stay dark, and a light background with untouched cards puts dark text on a
dark plate. check catches it by measuring text against its real backing,
but it is cheaper to know before the red check.

Every value the tool draws — colours, fonts, shadows, radii, padding, line
widths — comes from these tokens, so a theme is the whole look:

Every theme fills the same contract of variables, so a new scene kind or a
new overlay part never picks a stray colour from a rule default.

  slide page: palette, fonts, live background:
    --bg --glow --ink --body --mut --line --card --node --node-line --acc
    --acc2 --bad --good --bad-line --sans --mono --display --display-weight
    --display-tracking --display-case --bg-motion --bg-intensity
  type of kickers and subtitles: the kicker's case and tracking, the subtitle face and weight:
    --kicker-case --kicker-tracking --sub-font --sub-weight
  slide shapes and spacing scale (grid points):
    --radius-sm --radius-md --radius-lg --radius-xl --radius-pill --hairline
    --rule-size --rail-size --ring-size --dot-ring --ring-width --chart-axis
    --chart-line-width --chart-dot-ring --ba-line-width --code-hl-bar
    --space-xs --space-s --space-m --space-l --space-xl --space-2xl
    --space-3xl --dv-url-pad --dv-rim-width
  slide blocks: code, before/after, shadows, parallax, call to action, perspective:
    --code-name --code-gutter --code-kw --code-str --code-num --code-fn
    --code-type --code-com --code-pun --code-bg --code-bar --code-line
    --code-ink --ba-line --ba-knob-bg --ba-knob-ink --ba-label-bg
    --ba-label-ink --shadow-3 --shadow-color --px-edge --px-dim --cta-sheen
    --pv-glint --pv-glint-strength --pv-reflection --pv-shade --orbit-glow
    --step-halo --dot-halo --code-caret --code-hl-shadow --cta-glow
    --ba-line-shadow
  device frames and window buttons:
    --dv-shadow --dv-bar-tint --dv-bezel --dv-rim --dv-island
    --dv-browser-shadow --sc-traffic-1 --sc-traffic-2 --sc-traffic-3
  transitions between scenes:
    --tr-seam --tr-iris --tr-flash --tr-fill --tr-shade
  overlay shapes (frame units --u) and frame fractions read by code:
    --sc-glint-blend --sc-card-radius --sc-radius --sc-sub-radius
    --sc-hairline --sc-cap-bar-size --sc-spot-radius --sc-spot-width
    --sc-cursor-size --sc-keys-radius --sc-keys-size --sc-cursor-line-width
    --sc-sub-pad-y --sc-badge-pad-x --sc-badge-pad-y --sc-keys-pad --sc-pad-x
    --sc-pad-y --sc-edge --sc-mark-width --sc-mark-head --sc-mark-wobble
    --sc-arrow-width --sc-arrow-head --sc-spark-width --sc-ripple-size
    --sc-scrim-blur --sc-loupe-ring-width --sc-pip-ring-width
    --sc-progress-size
  overlay colours: captions, titles, cards, spotlight, marks, cursor, keys, progress:
    --sc-spot --sc-dim --sc-accent-soft --sc-fade --sc-cap-bg --sc-cap-line
    --sc-cap-ink --sc-cap-bar --sc-card-bg --sc-card-line --sc-card-ink
    --sc-card-body --sc-card-accent --sc-card-shadow --sc-card-accent-solid
    --sc-lower-bar --sc-sub-ink --sc-sub-bg --sc-sub-outline-ink
    --sc-sub-outline --sc-sub-accent --sc-sub-outline-shadow --sc-karaoke-ink
    --sc-karaoke-rest --sc-karaoke-bg --sc-badge-ink --sc-badge-bg
    --sc-badge-shadow --sc-scrim --sc-title-ink --sc-title-shadow
    --sc-cap-shadow --sc-sticker-shadow --sc-mark --sc-glint --sc-confetti
    --sc-spark --sc-spark-2 --sc-loupe-ring --sc-cursor-fill --sc-cursor-line
    --sc-cursor-shadow --sc-ripple-ring --sc-ripple --sc-ripple-glint
    --sc-keys-ink --sc-keys-bg --sc-keys-line --sc-keys-shadow --sc-progress
    --sc-progress-track --sc-pip-ring --sc-letterbox --sc-spot-shadow
    --sc-karaoke-halo --sc-ripple-shadow
