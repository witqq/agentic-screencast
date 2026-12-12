---
name: agentic-screencast
description: Create, revise or verify a video, MP4, screencast, narrated pitch, lesson, technical explanation, story, trailer or landing-page film. Use with recordings, original animation, code, diagrams or an optional Agentic Report page.
---

# Agentic Screencast

Build a local MP4 from one scenario. Use Markdown for slides, recordings, pages, Report and precise camera control. Use [cinematic JSON](../../docs/cinematic.md) for named subjects and actions. The tool coordinates timing, framing, captions, sound and export. You own the story, evidence and final judgement.

## Start with the assignment

- **New film.** Identify the audience, viewing context and what should change for them. Before drafting, match that purpose to the first table in the [navigator](../../docs/knowledge.md). Read the relevant passage. Find the strongest moment in the supplied material and decide what the viewer needs before it and what it resolves. Follow [standalone production](../../docs/workflows.md#standalone-production). Ask only about consequential gaps or missing permission.
- **Revision.** [Edit the affected passage](../../docs/workflows.md#existing-material-and-revisions) and its joins. Preserve approved speech, assets and series style. In delegated work [inherit the caller's decisions](../../docs/workflows.md#delegated-production).
- **Page film.** Take its purpose and available material from the brief or [Agentic Report](https://github.com/witqq/agentic-report/blob/main/skills/agentic-report/SKILL.md). A story, atmosphere, evidence or demonstration can fit. Return the MP4 and [web bundle](../../docs/workflows.md#video-for-a-page) with poster and appropriate captions. Report owns the page.
- **Existing export.** Go directly to [technical verification](../../docs/workflows.md#technical-verification-and-handoff) with the source and build report.

## While directing

For speech, [write a connected thought](../../docs/scenario-playbook.md#write-for-a-listener) before dividing it into beats. Supply context the viewer lacks. Separate evidence from forecasts. Pay off the opening. A gesture or silence can carry a turn.

Use `agentic-screencast craft <topic>` for a decision, `craft --find "phrase"` to locate a passage or `atlas --find <name>` to find a technique. Check fields with `schema <kind>` and options with `help <topic>`. For code follow an actual input through [architecture](../../docs/architecture-films.md) and [directed scenes](../../docs/directed-scenes.md).

Write the source directly or use `new <genre> --title "Your title"` for one editable shot. Add `--cinematic` for JSON. Omit `--title` for a worked example. Borrow its structure only when it fits. Replace sample material and claims.

## Use the smallest useful preview

For a new build, use `agentic-screencast plan --source <file>` to see effective settings. For cinematic scenes check where the direction came from. Override only what the material requires. For a local edit, inspect the affected scene and its joins. Use `script --visual --scene <id>` for framing, `--audience` for what the viewer receives or `script --speech` for pronunciation. Check the [voice and cost](../../docs/workflows.md#voice-and-permissions) before synthesis. A local stub provides timing without narration.

Use `frames` for composition or `animatic` for cinematic motion. Build the requested file, inspect representative moments and listen across significant joins when the task and environment allow it. Use `handover` for technical findings. A passing measurement cannot tell whether a viewer understood the argument. Repair the responsible passage, source, framing or mix and check the affected result.

Use `agentic-screencast build --source <file> --out film.mp4` to export. In a built checkout the CLI is `node <checkout>/dist/agentic-screencast.js`.
