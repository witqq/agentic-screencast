# Sound: music, accents and narration mixed together

music: {"file":"audio/theme.mp3","level":-24,"duck":20,"fadeOut":3}
sfx: [{"at":"m16","file":"audio/impact.ogg"}]
loudness: -14

The tool ships no sound: the scenario names files, the build mixes them.
music plays under the whole film at level (dBFS in pauses, default -26) and
drops under every beat of speech to duck dB below THAT beat's measured level
(default 20), with smooth edges; a new voice or pace moves the dips with the
audio, and a silent stub draft is ducked as if a voice spoke. fadeIn,
fadeOut and from shape the bed; it loops to the end.

Music by parts: music on a scene changes the bed from that scene on.
music: {"file":"audio/act2.mp3","at":"b2","from":12,"fadeIn":0.5}
music: stop b1.end+0.2
A file starts a new bed at the scene's start or at its anchor (b2, b2.end —
the end of that beat's speech, as everywhere in a scenario —
1.5s, 40%) and crossfades it over fadeIn (default 0.5 s) with the one that
played; stop silences the music at that moment in fadeOut (default 0.05 s,
a hard stop — the trailer's music stop before a punchline). level, duck and
from work as in the header; a later scene's music or stop ends it, and the
last bed fades out at the end of the film. A film may have scene music and
no header music at all. The build report lists every bed as audio.music.spans.

Tempo: bpm and offset (the first beat) set the music's grid for m-anchors
and snap. Leave bpm out and the build finds both in the file, from the
second the music starts to play, and reports them as tempo in the build
report ("detected": true); it prefers a tempo near 120, so a track in eighths
is read at its beat rather than twice as fast; name bpm (and offset) when a
track has no steady beat or you want a half-time grid.

Accents: sfx in the header uses the film clock (seconds, or m16 = the 16th
beat at bpm from offset); sfx on a scene uses its anchors (b2, b2.end, 1.5s,
40%); transition.sound plays before a cut. Only the part of an accent that
lies under words gives way to them: a hit in a pause keeps its full level,
and its tail under the voice drops duck dB (default 12) below the words with
short edges. duck: 0 lets an accent ride over the words; duckAll: true lowers
the whole accent instead. from and length take a piece of the file (skip a
slow start, keep only the hit) and fadeOut closes the piece:
sfx: [{"at":"b1","file":"audio/boom.wav","from":0.4,"length":1.2,"fadeOut":0.3,"gain":3}]
speechAt: 0.8 on a scene starts its narration that many seconds into the
scene — a hit or a card first, the voice after it; the beats, subtitles and
the ducking of music and accents move with it.
Every film with sound — narration alone too — is normalised to -14 LUFS
unless loudness names another target. The build measures the finished AAC
and corrects audio-only if its decoded true peak exceeds -1 dBTP; if it
cannot meet that ceiling, the build fails. Peak correction can leave the
achieved loudness below the target. A silent track (the stub voice) is left
as it is.
audio: false in the header writes a film without a sound track: the
configured voice still sets every scene's length and may call a paid provider.
Use --narration silent --voice-json '{"engine":"stub"}' to avoid synthesis.

The build report shows audio.music, audio.sfx[].underSpeech and
audio.loudness when normalization runs (target, input and measured).
audio.encoded gives the final AAC's integrated loudness and truePeak in dBTP
(each null if unavailable), and the corrected flag. audio: false has no audio measurement. Where to find free
music and sounds, how to choose them by genre and tempo, and how to credit
them: docs/sound.md.
