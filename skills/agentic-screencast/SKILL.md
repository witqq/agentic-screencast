---
name: agentic-screencast
description: Create, revise or verify a video, MP4, screencast, narrated pitch, lesson, technical explanation, story, trailer or landing-page film. Use with recordings, original animation, code, diagrams or an optional Agentic Report page.
---

# Agentic Screencast

Start with the person watching. What do they know on arrival, and what should they be able to explain, decide, feel or do by the end? Use the request and supplied material. Carry forward settled choices. Ask only for a missing decision that changes the result or a permission you actually lack.

## When writing

Work on one story. Give a newcomer the situation and a reason to keep watching. Follow a concrete person, object or decision through a change. If a sentence jumps from a fact to a recommendation, supply the missing reason or label the hypothesis and give a test. Resolve the opening promise. Let a silent scene tell the story through action.

For narration, first write the thought as connected speech. Read it without the scene labels. If it sounds generic, restore who did what, the consequence and any uncertainty. Then divide it at changes of meaning. Use [writing and repair examples](../../docs/scenario-playbook.md#write-for-a-listener) or `agentic-screencast craft coherence` when a passage drags or loses its thread.

## Choose a path

- **New film.** Follow [standalone production](../../docs/workflows.md#standalone-production). Use Markdown for mixed sources and exact controls. For a directed sequence of named subjects, try [cinematic](../../docs/cinematic.md). A genre starter is optional. [The knowledge map](../../docs/knowledge.md) connects decisions to examples and research.
- **A video for a page.** Start with its role and audience, from a brief or [Agentic Report](https://github.com/witqq/agentic-report/blob/main/skills/agentic-report/SKILL.md). A human story, atmosphere, evidence or a demonstration can all fit. Return the web bundle with a meaningful poster, captions where needed and the original MP4. Report owns the page. See [page handoff](../../docs/workflows.md#video-for-a-page).
- **Existing source or requested correction.** [Revise locally](../../docs/workflows.md#existing-material-and-revisions). Preserve assets and approved speech. For a delegated task, [inherit the caller's decisions](../../docs/workflows.md#delegated-production).
- **Technical explanation.** [Architecture films](../../docs/architecture-films.md) follows an actual input. [Directed scenes](../../docs/directed-scenes.md) covers a page, a recording, code and optional Report compositions.
- **Verify an export.** [Check the result](../../docs/workflows.md#technical-verification-and-handoff) using the existing source and build report.

## Use the smallest useful preview

Run `agentic-screencast plan --source <file>` for effective settings. Use `script --visual --scene <id>` to inspect a passage, `--audience` for available viewer channels and `script --speech` for pronunciation. Check the [voice and cost](../../docs/workflows.md#voice-and-permissions) before synthesis. A local stub provides timing without narration.

Use `frames` for composition or `animatic` for cinematic motion. Build the requested file, inspect representative moments and listen across significant joins when the task and environment allow it. Use `handover` for technical findings. A passing measurement cannot tell whether a viewer understood the argument. Repair the responsible passage, source, framing or mix and check the affected result.

Use `craft <topic>` or `craft --find "phrase"` for guidance, `atlas --json` for examples, and `help <topic>` or `schema <kind>` for exact syntax. In a built checkout the CLI is `node <checkout>/dist/agentic-screencast.js`.
