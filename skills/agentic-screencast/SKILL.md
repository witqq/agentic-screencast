---
name: agentic-screencast
description: Create, revise or verify a video, MP4, screencast, narrated pitch, lesson, technical explanation, story, trailer or landing-page film. Use with recordings, original animation, code, diagrams or an optional Agentic Report page.
---

# Agentic Screencast

Build a local MP4 from one scenario. Use Markdown for slides, recordings, pages, Report and precise camera control. Use [cinematic JSON](../../docs/cinematic.md) for named subjects and actions. The tool coordinates timing, framing, captions, sound and export. Choose the form that serves the audience. A genre, sample or template is optional. You own the story, evidence and final judgement.

## Choose the workflow first

When Moira is available, **use `moira/agentic-screencast-video`** for production, revisions and export checks unless the caller explicitly opts out. Before starting or resuming, [verify the server export against repository main and the installed definition](../../docs/workflows.md#use-moira-when-connected). Run it once, as a child when delegated. Inside this workflow follow its current step. Without access, follow the applicable local route below. Do not start a film workflow for tool help or maintenance.

The [checker](check-workflow.mjs) and [workflow](agentic-screencast-video.json) travel with this skill. For a copied skill without the repository, read `agentic-screencast help workflows` and run `node <skill-directory>/check-workflow.mjs <server-export.json>`. Use the matching npm installation for the linked guides. Resolve its root with `npm root -g` plus `/agentic-screencast` for a global install or locate `agentic-screencast/package.json` in the project.

## Start with the assignment

If another workflow commissions the film, respect its scope and follow [delegated production](../../docs/workflows.md#delegated-production) before any standalone advice. Reuse its goals, scope and permissions.

- **New film.** Identify who is watching, where, what they already know and what should change for them by the end. Before choosing a starter, match the request to the first table in the [navigator](../../docs/knowledge.md). For an analysis, account for the owner's ideas alongside other options. A sample can deserve analysis without becoming the selected answer. If a requested survey has support for only one case, report the gap to the lead agent, who owns research and concept development. Follow [standalone production](../../docs/workflows.md#standalone-production). Ask only about consequential gaps or missing permission.
- **Revision.** [Edit the affected passage](../../docs/workflows.md#existing-material-and-revisions) and its joins. Preserve approved speech, assets and series style. In delegated work [inherit the caller's decisions](../../docs/workflows.md#delegated-production).
- **Page film.** Take its purpose and available material from the brief or [Agentic Report](https://github.com/witqq/agentic-report/blob/main/skills/agentic-report/SKILL.md). A story, atmosphere, evidence or demonstration can fit. Return the MP4 and [web bundle](../../docs/workflows.md#video-for-a-page) with poster and appropriate captions. Report owns the page.
- **Existing export.** Go directly to [technical verification](../../docs/workflows.md#technical-verification-and-handoff) with the source and build report.

## Before choosing shots

[Find the audience’s starting point](../../docs/scenario-playbook.md#write-for-a-listener) before choosing an example or a format. A hook can earn attention while leaving the viewer lost. Establish enough of the situation for the first turn to make sense. A familiar task can start with the action.

For a spoken explanation, [write the whole argument](../../docs/scenario-playbook.md#build-the-argument-before-the-shots) in ordinary language before assigning shots or timing. Preserve what prompted the subject, why each idea follows and what the evidence leaves open. Prefer direct narration over announcing the plan or asking a question just to answer it. Preserve an intentional presenter, character or dialogue.

For a longer piece, [shape the whole film](../../docs/scenario-playbook.md#shape-the-whole-film). Decide what holds the parts together and which turn deserves the most attention. Let the ending address the scope of the opening.

## While directing

Choose what should stay visible first. Use `craft page` for custom graphics, `craft product-demo` for observed action or `craft story` for a silent image. Keep the same subject recognisable when switching between them.

Before synthesis, read `agentic-screencast script --source story.md --speech --audience` from start to finish without relying on the brief. Check where a new listener can first follow the story and whether the ending delivers what the opening led them to expect. Add `--around id` to read a revision with both joins. [Repair a leap](../../docs/scenario-playbook.md#repair-the-thought) wherever the listener has to invent a premise. If an action supplies that premise, check the action against the source and build observations. Silent and dramatic work can rely on image, sound or a deliberate pause.

At a change of direction, [edit the join](../../docs/directing.md#edit-across-a-change). Carry the action forward or give the new situation room to register. Use `script --visual --around id` for the adjacent shots, including silent ones. Add `--timing-from film.mp4` for playback ranges. For [voice and pauses](../../docs/sound.md#shape-a-spoken-passage) try `craft phrasing` or `craft rhythm`.

Use `agentic-screencast craft <topic>` for a decision, `craft --find "phrase"` to locate a passage or `atlas --find <name>` to find a technique. Check fields with `schema <kind>` and options with `help <topic>`. For code follow an actual input through [architecture](../../docs/architecture-films.md) and [directed scenes](../../docs/directed-scenes.md).

For a custom drawing, [seek its state and frame related objects](../../docs/directed-scenes.md#javascript-on-the-scene-clock) with the optional page helpers.

To integrate a workflow, use `agentic-screencast slides --source story.md --json` for [prepared scene files](../../docs/reference.md#prepared-scenes). It prepares the material without synthesizing narration. Use `plan` for a settings check that writes nothing.

Write the source directly or use `new <genre> --title "Your title"` for one editable shot. Add `--cinematic` for JSON. Omit `--title` for a worked example. Borrow its structure only when it fits. Replace sample material and claims.

## Use the smallest useful preview

For a new build, use `agentic-screencast plan --source <file>` to see effective settings. For cinematic scenes check where the direction came from. Override only what the material requires. For a local edit, inspect the affected scene and its joins. Use `script --visual --scene <id>` for framing, `--audience` for what the viewer receives or `script --speech` for pronunciation.

When the film needs narration, follow [voice selection, provider setup and permission](../../docs/workflows.md#voice-and-permissions) before synthesis. Use `voices --all` to offer choices and `help voice` for connection details. A local stub provides timing without narration.

Use `frames` or `animatic` for a specific staging question. After a full build, read `agentic-screencast review --source story.md --film film.mp4`. For a repair add `--around id`. Match what the audience gets to the brief. Use [the review guide](../../docs/workflows.md#read-the-cut-as-text) for gaps and `handover` for technical checks. Routine review uses local text. Report anything the evidence cannot establish.

**Only for a blind retelling**, prefer a simpler model in a fresh context. Give it just `review --audience` output and ask what it understood, without hints or a verdict. If model choice is unavailable, use a fresh context on the main model and say so. Use the main model for every check, comparison, repair and decision. Follow the workflow's independence requirements.

Use `agentic-screencast build --source <file> --out film.mp4` to export. In a built checkout the CLI is `node <checkout>/dist/agentic-screencast.js`.
