# Sound: music, accents and narration together

Decide what the listener should notice. Use silence when the picture carries the story. If speech matters, make it intelligible before adding a bed. Choose accents for changes the audience needs to hear. Supply licensed files for `music` and `sfx`. The mixer ducks music under narration and normalises the result. Check the licence for the intended distribution and give the owner the credits for commercial use. Bracketed numbers refer to the sources below.

## How the tool mixes

Read the [mix settings](../skills/agentic-screencast/references/sound.md) for music, accents,
speech and loudness, and [transitions](../skills/agentic-screencast/references/transitions.md)
for a sound or a music beat at a cut. Two numbers there come from broadcast
practice: music sits 18–25 dB under the voice and louder in the pauses, and a film for the web is
normalised to −14 LUFS with a −1 dBTP ceiling [77]. The build applies normalization when the signal
can be measured and needs adjustment, including films with narration alone.
Check `audio.music`, `audio.voices`, `audio.sfx[].underSpeech` and `audio.loudness`
in the build report. In [local review](workflows.md#read-the-cut-as-text), compare recording intervals with quiet passages in the mixed soundtrack. Music can continue through a voice pause. Neither signal strength nor a transcript can establish how a word sounded.
The build measures the finished AAC after encoding; `audio.encoded.truePeak` is
its decoded peak in dBTP and `audio.encoded.corrected` says whether an audio-only
correction was needed. A peak that remains above −1 dBTP fails the build.
`audio.encoded.integrated` is the achieved final AAC level. It can fall below
the target after peak correction and is `null` when an integrated reading is unavailable.
The `audio.loudness` normalization section can be absent on silence.
With `audio: false`, the MP4 has no audio stream or encoded sound measurement. The sections
below cover what the help does not: where the files come from, how to choose them and how to
credit them.

## Shape a spoken passage

Decide which thought is still developing and which word changes the meaning. Speak connected words together. Put the key contrast where it can be heard clearly, then leave room for the listener to take it in. Write for the chosen voice. A short breath inside a thought, a wait for a visible result and the start of a new subject have different purposes. Vary their treatment with the material. [Research on reading aloud](https://doi.org/10.1016/j.lingua.2013.04.005) relates discourse structure to pause length, pitch, intensity and rate. It does not prescribe a duration or a voice setting.

**Place the pause.** If the listener is still comparing the old picture, leave time at its end with `tail`. If the new image needs orientation, let it arrive before the first word with `speechAt` on the incoming Markdown scene. Redistribute time before lengthening the piece. An overlapping transition consumes some of the outgoing margin. A voice recording may already contain silence. Inspect [both sides](reference.md#review-a-join) against the exported timeline.

**Let sound lead or follow.** A sound from the next place can arrive under the old view. A sentence can also finish over a new image. These are familiar [split edits](https://helpx.adobe.com/premiere/desktop/edit-projects/trim-clips/perform-j-cuts-and-l-cuts.html). Use `transition.sound` for an advance cue or a timed `sfx` for an accent. To carry a sentence across a picture change, keep the sentence together and change the picture inside its scene. Separate narration files stay within their scenes. For a quiet explanation a clean pause may do more than another sound.

**Work with the voice.** Keep a natural phrase in one beat when splitting it would reset the intonation. Use timed subtitles for reading, `~` for an explicit spoken variant and `@moment` when an action needs its own beat. The built-in SpeechKit engine sends text. It does not infer a delivery style from the scene or interpret SSML as markup. A global speed or pitch adjustment cannot choose which word matters. For a specific performance, use an authorised recording or an engine that supports it. Reuse unchanged recordings when only picture timing needs work.

## Mix voices around an action

Keep a narrator's paragraphs in order. Use [separate local recordings](staging.md#overlap-voices) when an interruption, reply or chorus has its own timing. Start the reply at the end of the first line for a clean exchange, or move it earlier by a small offset for an interruption. Both voices stay audible in the mix unless other sounds mask them. Adjust the quieter part's `gain` or move a competing sound before changing the overall loudness.

If two people answer together, give them a common caption. If the second voice changes the answer, let viewers identify each line. To mark a physical contact, attach a scene `sfx` to the end of the movement. In the [strip](staging.md#inspect-the-strip), check which frame first shows contact and whether the planned sound falls in a speech interval. A cue on the sheet gives no evidence of its volume or intelligibility. Check the mixed result separately.

## Technical narration

Keep exact names in the picture and captions while preparing readable speech with a domain dictionary or a complete spoken variant. [Pronunciation](pronunciation.md) explains the choice, free preview, beat identity and paid cache. `references/voice.md` and `docs/atlas.md` give the callable fields.

## Network narration: pacing and recovery

Read `references/voice.md` or [the SpeechKit transport reference](reference.md#speechkit-request-pacing-and-recovery) for request pacing and retry settings. If consecutive calls fail while spaced calls work, set `SPEECHKIT_REQUEST_INTERVAL_MS` to the measured interval in the environment or `.env`. Keep transport settings outside voice JSON so paid beat cache keys remain unchanged. Resume with the same text, voice and cache; do not rebuild cached speech to diagnose a service failure.

HTTP 429 indicates a folder quota error; HTTP 504 alone does not establish that cause. Check the account's current limits instead of inferring them from a successful pause. [SpeechKit quotas and error guidance](https://aistudio.yandex.ru/en/docs/speechkit/qa/all).

## Where to find music

| Source | Licence | Credit | Commercial | Notes |
|---|---|---|---|---|
| Incompetech (Kevin MacLeod) | CC BY 4.0 [54] | **required**, exact template [53] | yes | direct MP3 download |
| Pixabay Music | Pixabay Content License [8] | no | yes | not in the API [9]; keep the track page URL in case of a Content ID claim |
| Free Music Archive | CC per track [52] | per track | per track | ND and NC tracks cannot go into a product film |
| ccMixter | CC per track [55] | yes | per track | search at https://dig.ccmixter.org by style, BPM and instrument |
| Mixkit | Mixkit Free License [60] | no | yes, with limits [61] | the Restricted License is personal non-commercial only [60]; no registration of tracks in Content ID |
| YouTube Audio Library | own or CC BY [48] | per track | **only safe on YouTube** | off-YouTube use is unstated [48]; use CC BY tracks elsewhere |
| Uppbeat free plan | own [56] | a code per video | **no brand or advertising use** [57][58] | not for company product films |

Some rows need more than a table cell:

- **YouTube Audio Library.** A CC track must be credited in the video description; a track under
  the standard Audio Library licence needs no credit. Tracks are downloaded only through YouTube
  Studio, with no programmatic access, and Creator Music licences explicitly do not carry over to
  other platforms [48][49].
- **Mixkit.** The Free License covers commercial YouTube, social and online-advertising use
  without credit [60]. Reviews add that its music may not go on CD or DVD, into video games or TV
  and radio broadcasts, and may not be registered in Content ID or passed off as your own [61].
- **Uppbeat free plan.** About three downloads a month; each gives a one-time credit code for the
  description of one specific video, and without it claims may follow. It covers personal channels,
  one per platform (YouTube, TikTok, Instagram) [56][57].

Credit template for Incompetech, verbatim [53]:

```
"Title" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/
```

Replace Title with the real track name, and put the credit where an interested viewer can find it
without effort [53].

## Where to find sound effects

| Source | Licence | Credit | Notes |
|---|---|---|---|
| Kenney.nl sound packs (Interface Sounds, Impact Sounds) | CC0 [83] | no | a zip of OGG files — clicks, switches, whooshy maximise/minimise, confirmations |
| Freesound | CC0, CC BY or CC BY-NC per sound [62] | CC BY needs it | filter `license:"Creative Commons 0"`; API needs a token [63] |
| Pixabay Sound Effects | Pixabay Content License [8] | no | UI and transition categories |
| Mixkit SFX | Mixkit Free License [59][60] | no | |
| Zapsplat free | Standard License [65] | **required** ("ZapSplat") | MP3 only and a download limit on the free plan; no redistribution or new sound libraries; premium drops the credit [65][66] |
| Sonniss GDC Game Audio Bundle | royalty-free, no credit [67] | no | 7+ GB of WAV; unlimited projects; no redistribution, no selling the sounds as they come, no AI training; keep a copy of the licence of the day [67] |

Freesound needs more than a table cell:

- **Credit.** The Freesound template is: "This video uses these sounds from freesound: "sound1" by
  user1 ( http://freesound.org/s/soundID/ ) licensed under CC BY 4.0". For a long list, link a
  separate credits page [62].
- **Content ID.** If YouTube Content ID wrongly claims a CC sound, dispute the claim with the
  sound's page URL and its upload date [62].
- **API.** A token is enough for the `previews` field (MP3 and OGG); `preview-hq-mp3` usually
  suffices for a film. Downloading the original file needs OAuth2 [63][64].

Search words: `whoosh`, `swoosh`, `swish` (a card flying in), `click`, `mouse click`,
`keyboard typing`, `ui tap`, `ui notification`, `pop`, `bubble pop` (an element appearing),
`riser`, `uplifter` (building to a reveal), `impact`, `hit`, `boom` (a title landing), `glitch`,
`transition`. On Freesound add the CC0 filter; on Pixabay and Mixkit browse the UI and Transition
categories.

### A trailer's sound vocabulary

An action trailer and its parody are cut to a small set of sounds. What each does, and the words
that find it in the sources above; where to put each in the film is in the trailer section of
[the scenario playbook](scenario-playbook.md).

| Sound | What it does | Search words |
|---|---|---|
| hit, impact | the payoff that lands a cut, a card or a title; its tail matters more than its attack [84] | `cinematic hit`, `trailer impact`, `boom`, `sub drop`, `metal hit` |
| braaam | a huge low brass blast; spend it once, on the title or the turn [85][86] | `braam`, `braaam`, `horn blast`, `cinematic brass` — or pitch an animal roar down for a parody |
| riser | builds height, loudness or density; must resolve into a hit or into silence [84] | `riser`, `uplifter`, `tension riser`, `swell` |
| whoosh | moves the eye from shot to shot; with a hit it is the run-up [84] | `whoosh`, `swoosh`, `swish`, `whip` |
| downer | the reverse of a riser: drops the energy [84] | `downer`, `power down`, `drop` |
| reverse | sounds before the thing it announces [84] | `reverse`, `reverse cymbal`, `reverse hit` |
| stinger | a short musical punctuation [84] | `stinger`, `sting` |
| ticking | a clock driving act two in even eighths or quarters [87] | `clock ticking`, `ticking tension` |
| record scratch | the comic stop: a scratch, a freeze frame, "yep, that's me" | `record scratch`, `vinyl scratch` |
| stutter, tape stop | a sound chopped in sixteenths; a tape slowing to a halt [88] | `stutter`, `glitch stutter`, `tape stop` |

Where they are: Mixkit's free sound effects list them by category — `cinematic`, `transition`,
`impact`, `whoosh` — under the Mixkit Free License, with no credit [59][60]; Pixabay Sound Effects
under the Pixabay Content License [8]; Freesound per sound, with the CC0 filter [62]; Sonniss GDC
bundles carry large cinematic and impact libraries under a royalty-free licence [67]. A trailer
bed with a build and a final hit can come from Incompetech, CC BY 4.0 with the credit template
above [53][54]. The tool ships none of these files: the film downloads its own and
credits them in `assets/CREDITS.md`. A downloaded effect with a slow start or a long tail is cut in
the scenario with `from`, `length` and `fadeOut` on the `sfx` entry, and `music: stop` on a scene
stops the bed at the hit.

## Choosing music for a genre and a pace

- There is no universal tempo. Corporate, SaaS and educational explainers sit best at 85–115 BPM;
  60–85 BPM gives the viewer time to think (finance, medicine, complex B2B); 115–140 BPM suits an
  energetic announcement [73]. Stock libraries label Slow 60–90, Medium 90–110, Upbeat 110–140 and
  Fast 140–160 BPM [79]. On TikTok tracks above 120 BPM tend to lift view-through rate
  (see [the vertical-video guide](vertical-video.md)).
- **Under a voice, only instrumental music**: lyrics compete with the narration [73].
- A trailer follows the music's arc — setting, build, peak [34 in the scenario playbook]; trailer
  composers keep to 4/4 or 12/8 [78].
- **Cutting to the beat.** Seconds per beat = 60 / BPM; at 120 BPM a beat is 0.5 s and a 4/4 bar
  2 s [74]. Frames per beat = FPS × 60 / BPM: at 30 fps and 120 BPM a beat is 15 frames and a 4/4
  bar 60 frames [74][75]. When the number is fractional (128 BPM at 24 fps gives 11.25), count
  each beat's position from the start of the track and round it [75]. A loop of 16 beats lasts
  60 / BPM × 16 seconds [76]. Calm rhythm: a cut per bar; tension: a cut per beat [74]. Compute each beat from the
  start of the track rather than adding a rounded step, or the cuts drift [75]; beware of
  half-time and double-time feel (70 BPM can feel like 140) [74]. In this tool `snap: "music"` and
  `m`-anchors do the arithmetic, and the build detects the tempo itself (`references/sound.md`, "Tempo").
- Because a scene's length follows its speech, pick a track with even energy for a narrated film
  and align only the opening and the end; save beat-cut editing for silent trailers [cf. 75].

## Licence and credit, every time

The steps — the licence on the file's own page, BY/SA/ND/NC, the TASL credit, `assets/CREDITS.md` —
are the same for every file and live in [the visual-assets guide](visual-assets.md), "Checking a
licence and writing the credit". One point is specific to music: music synchronised to picture is
always an adaptation, so a CC BY-SA track makes the whole film CC BY-SA, and an ND track cannot be
put in a video at all [52][71].

## Download and connect: a worked example

```bash
mkdir -p audio
curl -L -o audio/impact-moderato.mp3 \
  "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Impact%20Moderato.mp3"
curl -L -o audio/kenney-interface-sounds.zip \
  "https://kenney.nl/media/pages/assets/interface-sounds/fa43c1dd4d-1677589452/kenney_interface-sounds.zip"
unzip -o audio/kenney-interface-sounds.zip -d audio/kenney
```

```markdown
# Sound example
voice: {"engine":"stub","name":"silent","cps":15}
music: {"file":"audio/impact-moderato.mp3","fadeOut":2,"bpm":100}

## open · slides.chapter
title: Music under words
body: The bed drops under every beat and returns in the pauses.

The music dips while this sentence is spoken.

## next · slides.chapter
title: An accent on the cut
body: A whoosh leads into the next scene.
transition: {"kind":"whip","duration":0.6,"sound":"audio/kenney/Audio/maximize_006.ogg"}

The transition carries a short accent.
```

Credits for this example: "Impact Moderato" Kevin MacLeod (incompetech.com), CC BY 4.0; Interface
Sounds by Kenney (kenney.nl), CC0. The Kenney download link
contains a version stamp and may change — open the pack page [83] if it fails.

## Sources

8. Pixabay — Terms of Service / Content License. https://pixabay.com/service/terms/
9. Pixabay — API Documentation. https://pixabay.com/api/docs/
34. Rareform Audio — Trailer Music Structure. https://www.rareformaudio.com/blog/how-production-music-reveals-trailer-structure
48. YouTube Help — Use music and sound effects from the Audio Library. https://support.google.com/youtube/answer/3376882?hl=en
49. YouTube Help — Understand Creator Music usage details. https://support.google.com/youtube/answer/11611019?hl=en
52. Free Music Archive — License Guide. https://freemusicarchive.org/License_Guide
53. incompetech — Music FAQ. https://incompetech.com/music/royalty-free/faq.html
54. incompetech — Licenses. https://incompetech.com/music/royalty-free/licenses/
55. ccMixter. https://ccmixter.org/
56. Uppbeat — User Agreement. https://uppbeat.io/user-agreement
57. Uppbeat — How Uppbeat's music licenses work. https://uppbeat.io/blog/royalty-free-and-copyright-free-music/uppbeats-music-licenses
58. Uppbeat — Pricing. https://uppbeat.io/pricing
59. Mixkit — License. https://mixkit.co/license/
60. Mixkit — Official Information About Mixkit. https://mixkit.co/llm-info/
61. MixKit Review (2026). https://kripeshadwani.com/mixkit-review/
62. Freesound — Help / FAQ. https://freesound.org/help/faq/
63. Freesound API v2 — Resources. https://freesound.org/docs/api/resources_apiv2.html
64. Freesound API — Authentication. https://freesound.org/docs/api/authentication.html
65. ZapSplat — Standard License (via search snippets). https://www.zapsplat.com/license-type/standard-license/
66. ZapSplat — How to credit us. https://www.zapsplat.com/how-to-credit-us/
67. Sonniss — GDC Bundle License. https://sonniss.com/gdc-bundle-license/
69. Creative Commons — Recommended practices for attribution. https://wiki.creativecommons.org/wiki/Recommended_practices_for_attribution
71. Creative Commons — CC BY-SA 4.0 Legal Code. https://creativecommons.org/licenses/by-sa/4.0/legalcode.en
73. Bensound — Music for explainer videos. https://blog.bensound.com/creation-editing/music-for-explainer-videos/
74. ClipMusic — BPM for Video Editors. https://clipmusic.ai/blog/bpm-video-editing-guide
75. Tools for Film — BPM and Picture. https://www.toolsforfilm.com/blog/bpm-and-picture-editors-guide
76. Jan Baumann — How to use the BPM tempo to loop and extend music for videos. https://www.baumannmusic.com/2019/how-to-use-the-bpm-tempo-to-loop-and-extend-music-for-videos/
77. Pure Audio Insight — How Loud Should Background Music Be? https://pureaudioinsight.com/blogs/content-production/background-music-volume-how-loud-should-it-be
78. VI-CONTROL — Trailer Music time signatures? https://vi-control.net/community/threads/trailer-music-time-signatures.40508/
79. Envato Elements — Explainer video background music. https://elements.envato.com/audio/explainer+video+background+music
83. Kenney — Interface Sounds (CC0). https://kenney.nl/assets/interface-sounds
84. Duende Sounds — Trailer Sound Design Elements Explained. https://duendesounds.com/trailer-sound-design-elements/
85. Wikipedia — BRAAAM. https://en.wikipedia.org/wiki/BRAAAM
86. Richard Pryn — BRAAAMS: how to use the sound that everyone knows. https://richardpryn.com/braaams/
87. Richard Pryn — How to structure your trailer music. https://richardpryn.com/how-to-structure-trailer-music/
88. Wikipedia — Stutter edit. https://en.wikipedia.org/wiki/Stutter_edit

Source numbers share the reference index with the [visual-assets guide](visual-assets.md).
