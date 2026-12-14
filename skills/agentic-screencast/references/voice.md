# Narration modes: synthesis, a recorded human, or silence

  agentic-screencast voices [--engine <name> | --voice-json '{...}']
  agentic-screencast voices --all
  agentic-screencast voices --setup <openai|speechkit> [--port 3727]

voices prints a JSON array of names for one engine (default speechkit).
Use --all to compare built-in engines offline, without keys. Each entry
gives engine, voices, execution (local or network) and setup (whether the
engine offers key setup). An empty list means no names are available here.

Choose one voice in the film header. For a single run, pass a full
voice object with --voice-json. It replaces the scenario's voice.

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

OpenAI Realtime uses gpt-realtime-2.1-mini. The only voice fields are
engine and name (required), plus optional pitch and rules. Pick a name
from voices --engine openai. Spell out numbers in the spoken variant.
Before caching a take the engine compares its transcript with the prepared
words. It ignores case, spacing, punctuation and ё/е. A missing transcript
or changed words stop the build without an automatic paid retry. A match
cannot establish pronunciation. Tell listeners clearly
that the voice is AI-generated.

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
  openai     OpenAI Realtime synthesis over the network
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

A silent film is a legitimate mode, not a missing feature: leave the scenes
without prose, give each one duration, and the film carries its meaning in
captions and cards. agentic-screencast record opens the recording UI where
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
