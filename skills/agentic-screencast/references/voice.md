# Narration modes: synthesis, a recorded human, or silence

  agentic-screencast voices [--engine <name> | --voice-json '{...}']
  agentic-screencast voices --all
  agentic-screencast voices --setup <openai|speechkit> [--port 3727]

voices prints a JSON array of names for one engine (default speechkit).
Use --all to compare built-in engines offline, without keys. Each entry
gives engine, voices, execution (local or network) and setup (whether the
engine offers key setup). An empty list means no names are available here.

Choose one narrator in the film header. For a single run, pass a full
voice object with --voice-json. It replaces the scenario's voice.
For a dialogue or chorus with separate recordings, use [local WAV events](../../../docs/staging.md#overlap-voices).
Their speaker labels do not select synthesis voices. A timing stub leaves
these recordings audible when audio is enabled.

Run `agentic-screencast voices --plan cast.json` to check a [take sheet](../../../docs/staging.md#plan-local-takes)
offline. Bind the sheet with `events: {{takes: cast.json}}`. Changing the
text, role profile or direction can require a new local WAV. Moving a cue
alone preserves the take. Verify the selected recording before delivery.

voice: {"engine":"openai","name":"marin"}
voice: {"engine":"speechkit","name":"kuznetsov","speed":1.2}

Before using a network voice, get the owner's permission to send narration
to the provider and incur charges. Use --allow-paid only for an authorized build. Use --check to read effective settings without synthesis. Even build --keys-only can
cost money. Use stub for drafts.

On macOS or Linux, run voices --setup openai or voices --setup speechkit
on the owner's machine. Have the owner open the printed one-time local URL
and enter the key there. On Windows, use an environment variable.
Keep keys out of chat, command arguments, scenarios and version control.
The page explains where to get the key. Its server stops on save, cancel
or after 15 minutes. The default port is 3727. Use --port 0 for a free port.

On a cache miss, OpenAI looks for OPENAI_API_KEY and SpeechKit for CLOUD_KEY.
The environment takes precedence over .env (searched upwards from the
working directory, then from the installation). Last comes the key saved
by setup in ~/.config/agentic-screencast/<engine>.key (plain text, POSIX
mode 0600 in a 0700 directory). Run setup again to replace that key.
An explicit SpeechKit key_env names a variable to read only from the
environment or .env.

For OpenAI, omitting `model` selects [GPT-Live-1.2](https://developers.openai.com/api/docs/models/gpt-live-1.2).
Check the effective model with `build story.md --check` before authorizing a recording.
Choose a name from `voices --engine openai` such as `marin` or `willow`
or a project voice ID (`voice_…`). For a designed voice, include its creation
description in `instructions` along with the speaking style. Omit the sample text.

voice: {"engine":"openai","name":"marin","instructions":"Speak naturally, as if talking to one person."}

Set `"model":"gpt-live-1.1"` to keep Live 1.1. For Realtime, use
`voice: {"engine":"openai","model":"gpt-realtime-2.1-mini","name":"marin"}`.
Realtime accepts alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin
and cedar. Only Live accepts `instructions` and project voice IDs.
All three models accept `pitch` and `rules`.

Limit a Live beat to 3200 characters. Spell out numbers in the spoken variant.
Live waits for quiet after speech. If the first four seconds contain only
zero samples and no transcript events, the engine prompts Live once in the
same session. It stops after twelve seconds without an initial signal.
Even failed attempts can incur charges. Check usage before a retry.

## Checking OpenAI recordings

The engine compares the transcript with the prepared words, ignoring case,
spacing, ordinary punctuation and ё/е. It caches completed, audible recordings
even when words differ (`voice-transcript-mismatch`) or there is no transcript
(`voice-transcript-missing`). Look for warnings on stderr and in the build
result, including `--keys-only`, `--details` and cache hits. Position `s1/b2`
means the second beat in the first selected scene. Listen to flagged takes
before delivery. Even a match cannot establish pronunciation. Tell listeners
clearly that the voice is AI-generated.

An empty stream, silence, damaged audio, a disconnect or an incomplete
response stops synthesis. Keep the `.pending` receipt. The build never
automatically repeats the paid request.

On macOS or Linux, set `AGENTIC_SCREENCAST_VOICE_TRACE=1` in the process
environment before an authorized recording to log phases and counters.
Each OpenAI attempt, including a failed attempt, has a private directory
at `~/.config/agentic-screencast/voice-traces/<uuid>/`. Use the ID in the log.
Read `trace.json` locally for the prepared text, received transcript, signal
statistics, reported usage when available and outcome. If valid audio arrived,
`source.wav` contains the untrimmed incoming audio, including silence.
Keep these files private and remove them when no longer needed. Tracing is off
by default. Cache hits create no trace. Tracing leaves spending controls intact.

## Personal OpenAI profile

On macOS or Linux the owner can create `~/.config/agentic-screencast/anna/profile.json` as a regular private file with mode 0600. Use owner-controlled directories without links or group/world write access. Use a project voice you have permission to use. Replace the fictional ID and direction locally.

```json
{"voiceId":"voice_example","instructions":"Read at a calm pace.","preset":"anna-20"}
```

Use `voice: {"engine":"openai","name":"Анна"}` in a film. The optional `anna-20` preset adjusts pitch, pace and equalization. Omitting it uses trimming and gain adjustment alone. A change in the profile changes the voice cache. The local file contains no API key. OpenAI receives the selected ID, instructions and narration during authorized synthesis.

For a new film an explicit voice wins, followed by `defaults.json`, then the installed Анна profile and finally the template. Existing scripts without a voice keep the timing stub. The OpenAI listing shows built-in voices for Live 1.2 plus Анна when installed. A listing does not establish availability in your account.

For a custom Live project ID in [starter settings](vertical.md#personal-starter-settings), use `name` and optional `instructions` inside `voice`. Both private profiles use `gpt-live-1.2` unless the local file specifies a Live model. Keep explicit settings such as `"model":"gpt-live-1.1"` to resume with the same voice and cache.

Use mode 0600 for the settings file. `new` stores the reference `local` and a fingerprint for a project ID. Keep the generated fields together. If the account voice changes, restore the matching settings or choose another authorized voice explicitly. Ordinary built-in settings are copied into a new source, including speaking style. Keep those and any explicit command-line choices suitable for the film's audience and repository.

## Parallel OpenAI recordings

Builds request one recording at a time by default. In the process environment set `AGENTIC_SCREENCAST_VOICE_JOBS` to an integer from 1 to 4. For example, run `AGENTIC_SCREENCAST_VOICE_JOBS=2 agentic-screencast build story.md --check` to inspect the choice. Set it again for the authorized build. This setting is independent of browser workers. It applies to Realtime and Live, including private profiles. Identical prepared phrases use the same recording. Separate processes do not share this limit.

Higher limits increase simultaneous exposure to charges. After an error the build stops starting new requests and waits for the ones already sent. Keep the cache and its pending receipts. Use one working directory or set the same absolute `AGENTIC_SCREENCAST_HOME` for previews and production. With the default home, a recording or receipt from an earlier spoken animatic beside the source can also be reused.

Omitting `model` and specifying `gpt-live-1.2` share audio and pending requests. To continue a Realtime film, set `"model":"gpt-realtime-2.1-mini"` even if the source omitted it. This preserves the original voice across edited and unchanged beats. When a default Live request would incur a new charge and the cache contains a matching Realtime recording or receipt, the build stops. Select Realtime to resume or explicitly choose `gpt-live-1.2` only after permission for a separate recording.

Preserve the original cache, including its metadata. For older recordings, keep the order inside inline `voice.rules` dictionaries until the first successful reuse. A reordered dictionary can cause a cache miss and another charge. If only metadata or a pitch-shifted copy remains, the build stops before another charge. Restore the original take and its matching metadata before continuing.

For each unresolved request, verify usage and get permission for a possible second charge. Add one `--retry token` to the same authorized command. Only that request may be sent and its limit is one. If other takes are missing, `Retry saved` means the audio was recovered and the export remains incomplete. Reconcile other tokens separately. Resume without the retry flag when any remaining new recordings are authorized. Do not change the text or the cache to escape a pending receipt.

## Other engines and pacing

SpeechKit transport settings are read from the environment or .env:
  SPEECHKIT_REQUEST_INTERVAL_MS  0 by default, integer 0–60000; a minimum
      pause after a response body finishes before the next request starts
  SPEECHKIT_MAX_ATTEMPTS  3 by default, integer 1–5; total attempts for
      HTTP 429 only. Transport failures and gateway errors never resend the request
Requests are serialized within one process. Retries wait 1.5 s, then 3 s,
then 6 s and 12 s; Retry-After can extend the pause up to 60 s.
Other HTTP errors are not retried. Set max attempts to 1 to disable retries.
These settings do not belong in voice JSON and do not change paid audio
cache keys. Restart the same build with unchanged text, voice and cache.
Separate CLI processes do not share this queue; avoid concurrent synthesis
with the same account when diagnosing service failures.

Shipped engines:

  stub       silence of the right length; free, for drafts and checks
  openai     OpenAI Realtime or GPT-Live synthesis over the network
  speechkit  Yandex SpeechKit synthesis over the network. The voice
             data's lang defaults to ru-RU, so an English voice needs
             "lang":"en-US" or it reads the English text as Russian
  say        the offline macOS synthesizer. voices --all lists installed
             voices on macOS. Set "name" to one of them, e.g. Samantha for
             English. The default is Milena. Speed is not applied. Use a
             system voice only with the owner's explicit permission (see Voice and permissions
             in docs/workflows.md). Inside a beat's spoken variant (~),
             [[rate 140]] sets words per minute and [[slnc 300]]
             inserts 300 ms of silence —
             ~ [[rate 130]] In a world [[slnc 400]] where pâté is served at seven
  piper      a local neural synthesizer, offline
  recorded   no synthesis: it finds the take a human recorded for the beat

Any other name is a command implementing the engine contract, so a project
can bring its own synthesizer without changing the tool.

For a film without an audio stream, use audio: false and a stub narrator.
Omit prose in scene kinds that allow it and give drawn scenes a duration.
A [simple video cut](../../../docs/staging.md#cut-two-clips) can use each
clip's own length. agentic-screencast record opens the recording UI where
a person reads the beats one by one; recorded then picks those takes up.

Each paragraph of prose is one beat: it has its own take, its own length and
its own cache key, so rewriting one sentence re-renders one beat. A line
starting with ~ gives the spoken variant of that beat, while the screen keeps
the written one. Reading rules (pronounce) and lang belong to the film.

Prepare Russian technical speech separately from exact screen identifiers:
  pronounce: {"say":{"CanvasStage":"канвас стейдж","advance":"эдванс"}}
Or name a JSON file relative to the scenario: pronounce: pronunciation.json.
A complete ~ variant overrides the dictionary for that beat. voice.rules
replaces the film's pronounce rules; it does not merge with them.
For an editor, speechPlan and visualScript from agentic-screencast/compiler expose the prepared words and actions without synthesis. See docs/pronunciation.md.
Measured anchors follow the prepared audio, not the original spelling.
Karaoke word timing is approximate; subtitle is clearer when spoken terms and
written identifiers differ substantially. Agree the voice once; do not ask
for permission for each pronunciation correction.

The stub's cps is the pace a draft assumes; a real voice has its own.
Measured SpeechKit pace at speed 1, in spoken characters per second:

  kuznetsov  about 10
  filipp     about 12
  john       about 16

These are starting estimates for the measured voices and material, not
promised durations for every text. Scenes timed on a wrong pace come out longer or shorter in the final,
and their timing has to be redone. Measure the pace first: voice one scene
with the final voice without drawing it —
  build --only <scene> --keys-only --voice-json '<the final voice>'
— and set the stub's cps to that scene's characters divided by the seconds
its beats report (spoken). That scene's takes are cached by text and voice,
so the final build does not pay for them again.

pitch in the voice data shifts every beat by that many semitones after
synthesis and keeps its length: voice: {"engine":"speechkit","name":"filipp",
"pitch":-3} gives a lower, heavier read. The take is cached without the
shift, so trying another pitch synthesises nothing and costs nothing.

Voice decisions and permissions are in docs/workflows.md. voices lists what an
engine offers. For a trusted external engine, checkVoice(command, true) from agentic-screencast/diagnostics performs real synthesis. Obtain permission for the program and charge first.
