# Find the knowledge for the creative question

This is the reading map for making a film. Start from the material, the audience and the change in understanding or feeling the film should create. Read the branch needed for that decision; the source documents remain the detailed knowledge, with their research, examples and limitations. This map adds no approval, worksheet or validation round.

| Creative question | Read | What you get |
| --- | --- | --- |
| Am I planning a film, producing for a caller, revising a source or checking an export? | [Production routes](workflows.md) | Applicable steps, media and voice permissions, build and handoff |
| What should I say first, and why should anyone care? | [Write for a listener](scenario-playbook.md#write-for-a-listener), `craft opening`, `craft hook` | Give the immediate situation, open a real question and pay it off. |
| The prose sounds synthetic or the reasoning jumps | [Repair the thought](scenario-playbook.md#repair-the-thought), `craft language`, `craft coherence` | Reconnect a fact to its consequence. Preserve the author's voice and limits on the claim. |
| Should the page introduce a story or show a process? | [Page handoff](workflows.md#video-for-a-page), [silent short](../example/storytelling/story.md) | Choose a film by what the viewer needs from it. Supply a portable result. |
| How can I direct a sequence without hand-timing each move? | [Cinematic](cinematic.md), [transformation](../example/motion/transformation-continuity.cinematic.json) | Name the subject, beats and action. Preview and override a staging choice. |
| Which visual relation will the viewer need to follow? | [Visual questions](directing.md#choose-a-picture-by-the-question) | A choice of display, the detail it protects and an error it prevents. |
| What is this film about, and how does it develop? | [Scenario playbook](scenario-playbook.md) | Genre alternatives, argument and narrative development, evidence, hooks, endings and researched sources |
| What must the viewer understand at this moment? | [Directing](directing.md) | Identity, change, causality, location, comparison and staging alternatives |
| How do real components, code and events become understandable? | [Architecture films](architecture-films.md), [real-code example](../example/architecture-walkthrough/README.md) | Choose the view by task: predicates, lifecycles, message order, ownership, payload changes and dense dependency lookup |
| Can several actions work together? | [Combinations](combinations.md) | Attention hierarchy, causal timing, reading, continuity, speech and camera coordination |
| Which tools can stage the chosen explanation? | [Tools atlas](atlas.md), [directed scenes](directed-scenes.md), [motion vocabulary](motion-design.md), [technique selection](technique-selection.md), `schema` | Report objects/actions, existing entrances, depth, backgrounds, text, camera and transitions; exact callable fields are in help/schema |
| Which mistakes obscure the explanation? | [Film craft](film-craft.md) | FC rules and concrete counterexamples; apply each rule within its stated scope |
| How should the image look? | [Visual design](visual-design.md), [theme tokens](theme-tokens.md) | Composition, type, spacing, palette, subject treatment and measured constraints |
| How do I frame for a phone? | [Vertical video](vertical-video.md), [whole-interface orientation](directed-scenes.md#show-the-whole-interface-before-a-detail) | Whole-to-detail UI context, safe zones, reading size and automatic conversion limits |
| What should I hear and read? | [Sound](sound.md), [pronunciation](pronunciation.md), [subtitle research](research/subtitles.md), [font research](research/fonts.md) | Narration/music/accent hierarchy, source and licence records, competing evidence and typography |
| Where does the material come from? | [Visual assets](visual-assets.md), [reference](reference.md#recording-real-actions) | Real footage, local media, provenance and recording contracts |
| How do I recover a failed assembly without repeating paid narration? | [Frame budgets and cached assembly](assembly.md) | Integer timing, cache reuse, accepted AAC and the limits of finish-only recovery |
| How do I operate the tool? | [Reference](reference.md), `help <topic>` | Single scenario input, providers, clocks, measured speech, builds and delivery |

For a code tour, trace the caller, the owner's responsibility, the selected implementation and the result's consumer. Match each mechanism to its own example. Use the architecture films guide for the narrative and the [frame observation contract](reference.md#code-tour-frames-and-narration) to connect the spoken operation with a named target. Read the compact build and delivery results; failed evidence identifies the beat and reason.

Scenario, staging and tool choice are different decisions. A genre is not a layout. A layout is not a story. A technique demonstration is not a recommendation to use every technique in one film. Use the relevant evidence and recommendations to reason about your material, rather than choosing one recipe and filling its boxes.

Sources, conditions of measurement, conflicting findings and evidence limitations belong beside the facts they qualify. Timing guidance borrowed from interfaces describes an interaction context; a film may need a different reading hold. A measured parameter can inform staging without proving that staging is artistically effective.

## Craft rules to consult first

Select the rules that apply to the scene and audience. `craft FC-4` opens a specific rule with its counterexample. `craft --find "Cyrillic coverage"` searches installed guides and research notes by phrase. `craft <topic>` lists the rules behind a technique or a report finding. [Film craft](film-craft.md) gives their rationale and counterexamples.

- **FC-2** Ground the subject in source evidence.
- **FC-41** Group capabilities into a meaningful explanation for the viewer.
- **FC-4** Make the spoken story coherent before distributing it across beats and scenes.
- **FC-40** Give a pivotal result enough clear screen time to explain its evidence.
- **FC-13** When showing recorded motion, make the promised change legible at the viewing size.
- **FC-3** Preserve context and relationships as the explanation develops.
- **FC-64** Use distinctive material early in a short product film. Technical material can open with its problem or a map.
- **FC-65** Close on a result or synthesis. Name a next action when the audience needs one.
- **FC-16** Use the product's terminology in captions and match each to the visible subject.
- **FC-25** Place a motion or reading hold where it serves the explanation and check the measured time.
- **FC-56** Check factual claims against their sources.
- **FC-58** Give each frame an understandable focus that remains readable at its viewing size.
- **FC-31** Use the caption, authored scene and measured observations to reconcile the visible subject after the build.
- **FC-57** Use the encoded size, legibility and target evidence to verify the promised view.
