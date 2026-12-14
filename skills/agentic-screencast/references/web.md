# A finished film for a web page

agentic-screencast web film.mp4 --out web [--width 1280] [--quality balanced] [--mute]

The build writes H.264 at high quality — the format for review, which every
player opens. A page does better with AV1: in this product's measurements it
is about 40% lighter than H.264 at the same frame similarity. VP9's size
depends on the material and the chosen quality; it can be larger than H.264.
The web report gives each output's measured bytes. Not every browser plays
AV1 (older Safari), so web writes all
three and a <video> snippet whose <source> lines go in order of preference;
the browser takes the first it can play and H.264 stays last as the fallback.

  --formats   av1,vp9,h264 (default all three; AV1 is skipped, and said so,
              when this ffmpeg has no AV1 encoder)
  --width     scale down, never up; height follows the aspect
  --quality   high (default) | balanced | small — the same step gives the
              three codecs a comparable picture
  --mute      drop the sound: a muted autoplaying loop needs none. A film
              whose sound track is digital silence (a stub-voiced draft
              without music: peak at or under -80 dBFS) leaves without a
              track by itself, with audio: false and a muted loop snippet
  --poster    the second shown before playback (JPEG and WebP)
  --captions  WebVTT or SRT captions. By default a verified build SRT travels
              with the film as an independent WebVTT captions track.
  --chapters  a WebVTT chapter file; by default film.chapters.vtt, which the
              build writes beside a film that has parts, joins as a track
  --thumbs    seconds between seek thumbnails (default: 1/60 of the film;
              0 for none): one sprite and a WebVTT track of #xywh cells that
              players show over the timeline
  --gif       a looping GIF for a README, a ticket or a chat where video does
              not play: the piece in seconds (--gif 2-8; bare --gif takes the
              first six), 12 frames a second, its own palette, --gif-width
              (default 640); the report gives its size in bytes

Each <source> type names the codecs read from the file's own headers — the
H.264 and AV1 profile and level, the AAC profile — so a small film does not
claim a level a browser may refuse.

Every output is checked, not trusted: codec, frame size and duration against
the film, frame similarity (SSIM) against the film at the same size, and for
MP4 the index at the start of the file so playback starts before the download
ends. The report is JSON on stdout.

Beside the files web writes film.web.json, a manifest for the page that shows
the film: size, duration, whether it has sound, the posters, the sources in
order of preference with their type and bytes, captions, the chapter track and its
language, the thumbnails and the GIF — every path relative to the manifest, so
the folder moves as a whole. A page builder reads it instead of guessing file
names; agentic-report takes it as ::video{from="web/film.web.json"} (or the
folder). The language is --lang, otherwise the one the build wrote into
film.report.json.
