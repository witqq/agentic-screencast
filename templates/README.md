# Start a scenario

For your own material, start in a fresh directory. No genre or JavaScript is required.

```bash
agentic-screencast new --title "Night mail" --no-defaults
agentic-screencast frames story.md --strip
```

The first command writes one four-second title slide to `story.md`. Add `--cinematic` to that command for a directed opening with an editable `title.html` instead. Omit `--title` and the genre for an untitled opening. `--no-defaults` skips personal settings so the example starts with the free `stub` voice.

Edit the scenario and repeat the second command to inspect sampled frames and timing before encoding. The strip lists sound cues. It cannot demonstrate smooth motion or play the mix. See [staging](../docs/staging.md) for a closer look at one passage and the [paired examples](../example/staging/story.md) for moving one object between two points on an HTML page or a canvas.

## Borrow a sequence

Decide where the audience can enter the story and what they should take away before borrowing a sequence. Preserve that thread when fitting the material to shots. `agentic-screencast new <genre>` writes an editable Markdown outline and its page assets. Replace the instructions in angle brackets, illustrative numbers and demo assets. Drop sections that do not serve the question. Use the actual evidence for a claim. Use a hypothetical calculation when the pitch is about an experiment and label it accordingly.

`new <genre> --cinematic` creates a [complete example](../docs/cinematic.md) in Russian with named subjects, a timed scene sequence and editable HTML. Try `new trailer --cinematic` for a fictional lighthouse story or `new pitch --cinematic` for a bakery's pricing experiment. `--format vertical` changes the frame, while the purpose determines the story. [Author notes](checklist.md) are optional and separate. Adding `--title` to either genre command selects a single opening and skips the sample sequence. See [the playbook](../docs/scenario-playbook.md#write-for-a-listener). Every full example already moves — a camera move on its slides, a
connected flow between scenes, a pointer or a mark on its pages — and passes `build --check`; which recipe
of [the motion-design guide](../docs/motion-design.md) each genre follows is in the playbook's
**Motion** paragraph for it.

```bash
agentic-screencast new product-demo --no-defaults
agentic-screencast frames story.md --strip
agentic-screencast build story.md --out draft.mp4
```

Run this example in a separate directory. Both starters write `story.md` by default and refuse to overwrite an existing scenario.

## Which skeleton for which film

The table says where each skeleton's shape comes from; the reasons are in the guide's section for
the genre.

| Skeleton | Recommendation in the guide | Where it is in the skeleton |
|---|---|---|
| `pitch` | a chapter per act, "is / could be" contrast, one proving number with its source and date, one clear ask; confident, calm motion | `flow: auto`; `slides.hero` over the result with `move: dolly` and `text: blur` (remove the phrase style to show the title's marked word instead); `slides.compare` with the old way struck out; a pointer that presses a control on the `solution` page; `slides.counter` with `spark:`, `pace: calm` and `note`; `slides.outro` with `cta` over the result |
| `product-demo` | the problem over a real frame, the win first, "so what?" said over the shot, a next step over the result; the product's action carries the motion | `flow: auto`; `slides.hero` with `image` and `move: dolly`; `win` page with `spotlight` and a glint; `how` page with a pointer that presses (`magnet`, `click`) and a toast of what the press did; `captions`; `slides.outro` with `cta` and `image` |
| `trailer` | cold open on the product, cards that slam in between shots, hard cuts toward the climax, a dip before one end title | `cold-open` page with a slow film push-in, `slides.card` + page pairs, a card with the product in its letters (`fill`), `transition: cut` and `dip`, a snappy film push-in, `look: trailer`, `slides.titlecard`; add authored `flash`, `shake` or `rgb` only with a sound accent |
| `explainer` | the question over the result, names first, the misconception refuted, steps, focus that moves with the narration | `flow: auto`; `slides.hero` with `image` and `move: dolly`; `slides.chain` (a pulse runs along it); `slides.compare` with `(bad)` and the belief struck out; `slides.steps` with `move: push`; `spotlight` with two stops and a hand-drawn underline; `captions` |
| `release` | the capability as a promise, what changed, before and after, where to find it | `flow: auto`; `slides.hero` over the result with `move: dolly`; `slides.compare` of before and now with the old way struck out and the new one marked (not a grid of emoji cards); `before`/`after` pages, the `after` press answered by a boop and a toast; `slides.outro` with `url` over the result |
| `reel` | hook in the first seconds, 9:16 safe zone, captions always on, push-ins on the detail | `flow: auto` (seams go up, like a feed); `slides.hero` of 2.5 s over the result with `move: push`; `slides.steps` at `pace: brisk`; `format: vertical`, karaoke `captions` with `srt`, `spotlight` |

For a Markdown music bed follow the [sound guide](../docs/sound.md). Cinematic scenes can supply generated music or accents. Use `sound: false` in the source to turn off automatic sound, or request a video without an audio stream using `--narration silent` with a stub voice.
