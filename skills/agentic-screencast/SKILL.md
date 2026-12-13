---
name: agentic-screencast
description: Create, revise or verify a video, MP4, screencast, narrated pitch, lesson, technical explanation, story, trailer or landing-page film. Use with recordings, original animation, code, diagrams or an optional Agentic Report page.
---

# Agentic Screencast

Build a local MP4 from one scenario. Use Markdown for slides, recordings, pages, Report and precise camera control. Use [cinematic JSON](../../docs/cinematic.md) for named subjects and actions. The tool coordinates timing, framing, captions, sound and export. You own the story, evidence and final judgement.

## Start with the assignment

- **New film.** Identify who is watching, where and what they came to understand, decide or feel. Before choosing a starter, match the request to the first table in the [navigator](../../docs/knowledge.md). An open question can need several directions in one film. If a requested survey has support for only one case, report the gap to the lead agent, who owns research and concept development. Follow [standalone production](../../docs/workflows.md#standalone-production). Ask only about consequential gaps or missing permission.
- **Revision.** [Edit the affected passage](../../docs/workflows.md#existing-material-and-revisions) and its joins. Preserve approved speech, assets and series style. In delegated work [inherit the caller's decisions](../../docs/workflows.md#delegated-production).
- **Page film.** Take its purpose and available material from the brief or [Agentic Report](https://github.com/witqq/agentic-report/blob/main/skills/agentic-report/SKILL.md). A story, atmosphere, evidence or demonstration can fit. Return the MP4 and [web bundle](../../docs/workflows.md#video-for-a-page) with poster and appropriate captions. Report owns the page.
- **Existing export.** Go directly to [technical verification](../../docs/workflows.md#technical-verification-and-handoff) with the source and build report.

## While directing

For speech, [write a connected thought](../../docs/scenario-playbook.md#write-for-a-listener) before dividing it into beats. Before synthesis, read `script --speech --audience` straight through. Can someone follow each turn without the chat or scene titles? [Repair a leap](../../docs/scenario-playbook.md#repair-the-thought) in the narration before adding pictures. Keep natural phrasing when timed captions span several screens. Keep the ending addressed to that viewer. Separate evidence from forecasts. A gesture or silence can carry a turn.

Use `agentic-screencast craft <topic>` for a decision, `craft --find "phrase"` to locate a passage or `atlas --find <name>` to find a technique. Check fields with `schema <kind>` and options with `help <topic>`. For code follow an actual input through [architecture](../../docs/architecture-films.md) and [directed scenes](../../docs/directed-scenes.md).

Write the source directly or use `new <genre> --title "Your title"` for one editable shot. Add `--cinematic` for JSON. Omit `--title` for a worked example. Borrow its structure only when it fits. Replace sample material and claims.

## Use the smallest useful preview

For a new build, use `agentic-screencast plan --source <file>` to see effective settings. For cinematic scenes check where the direction came from. Override only what the material requires. For a local edit, inspect the affected scene and its joins. Use `script --visual --scene <id>` for framing, `--audience` for what the viewer receives or `script --speech` for pronunciation. Check the [voice and cost](../../docs/workflows.md#voice-and-permissions) before synthesis. A local stub provides timing without narration.

Use `frames` for composition or `animatic` for cinematic motion. Build the requested file, inspect representative moments and listen across significant joins when the task and environment allow it. Use `handover` for technical findings. A passing measurement cannot tell whether a viewer understood the argument. Repair the responsible passage, source, framing or mix and check the affected result.

Use `agentic-screencast build --source <file> --out film.mp4` to export. In a built checkout the CLI is `node <checkout>/dist/agentic-screencast.js`.
