# Find a production decision

Search by an English or Russian phrase. Read the matching decision and open only the relevant numbered sections in [Film craft](../../../docs/film-craft.md). The numbers below are starting points, in reading order. Examples illustrate a technique. Check fit before borrowing structure or words. All paths in code spans start at the package root.

## slides

Film craft 58, 59, 36, 9, 43.

## passages · читка, раскадровка, диалоги, фрагменты, главы, storyboard, reading, includes

[Share a named passage](../../../docs/staging.md#share-markdown) between illustrated pages, narration and an interactive view. Group complete scenes in an included part. Check the breaks and the player's controls on a phone. See `example/staging/reading.md`.
Film craft 58, 9.

## page · своя графика, authoring, модель, custom graphic, авторская сцена

When the shape carries the idea, keep a landmark in the page and draw the changing part with renderAt(t, timeline). Use a real take to demonstrate observed behaviour. See docs/directed-scenes.md for the scene clock.
Film craft 13, 43, 9, 58, 60. Fields in `docs/atlas.md`. Optional example in `example/technical-views/guided-story.md`.

## video

Film craft 21, 25, 54, 19, 46.

## strip · монтажная лента, раскадровка, кадры, сравнение, preview, frames, compare, safe area

Inspect the [source strip](../../../docs/staging.md#inspect-the-strip) before export. Sample each side of a join, then use a narrower window for contact or a brief caption. Keep production cues private. To [follow a comment after retiming](../../../docs/staging.md#review-a-change), compare by event, find the source and check contact in the new frame.
Film craft 9, 31, 58.

## events · события, диалог, голоса, синхронизация, overlap, cue, local WAV, SFX

Use [parallel intervals](../../../docs/staging.md#schedule-events) for simultaneous actions. Keep local recordings separate even when they share one caption. [Plan local takes](../../../docs/staging.md#plan-local-takes) by role and direction. Check which WAVs need recording.
Film craft 16, 34, 61.

## animation · анимация, позы, якоря, передача, взгляд, рот, свет, DOM, Canvas, transfer, sprite, lip sync, parallax

Use [shared contacts](../../../docs/staging.md#move-one-object) and [seekable reactions](../../../docs/staging.md#reuse-the-drawing). The drawing and the camera can follow different layers. See `example/staging/story.md`.
Film craft 3, 9, 58.

## report

Use a selected Agentic Report composition when its objects already explain the relationship.
Film craft 60, 58, 7, 18, 33. Fields in `docs/atlas.md`. Optional example in `example/directed-compositions/change-event.md`.

## trailer · трейлер

Film craft 44, 63, 52, 61, 48.

## spotlight

Film craft 7, 18, 33, 50, 45, 60.

## camera · камера

Establish the wider layout before approaching a detail. Keep the final state readable.
Film craft 7, 45, 50, 33, 60. Fields in `skills/agentic-screencast/references/overlay.md`. Optional example in `example/interface-overview/story.md`.

## speed

Film craft 17, 8, 54, 25.

## freeze

Film craft 17, 8, 45.

## captions · субтитры, титры, subtitles

Film craft 5, 6, 16, 34, 35, 51, 53.

## text

Film craft 5, 16, 24, 36, 59.

## cards

Film craft 24, 5, 6, 16.

## editing · монтаж, стык, склейка, монтаж переходов, смена темы, переходы между сценами, переходы между блоками, edit, cuts, montage

Decide whether the next shot continues an action or asks the viewer to start again. Keep a landmark or establish the new situation. Read the adjacent shots in the source or use `review film.mp4 --around id` on an export. See docs/directing.md under Edit across a change.
Film craft 52, 3, 9, 61.

## rhythm · ритм, темп, ритм рассказа, пауза, паузы, темп речи, pacing, pace, pause, pauses

Decide where the viewer needs time. Hold the outgoing result with tail or let the next picture arrive before the voice with speechAt. Compare nearby passages, not a target pause length. See docs/sound.md under Shape a spoken passage.
Film craft 9, 52, 61.

## chapter · новая глава, глава, главы, начало главы, открывающая сцена, chapters, chapter opening

Close the previous thought and give the next one a reason to begin. A scene can orient viewers through action. Use part for navigation. See docs/scenario-playbook.md under Shape the whole film.
Film craft 3, 64, 65.

## emphasis · акценты, акцент, выделить главное, кульминация, фокус внимания, accent, climax

Choose the change worth noticing. Keep its reference visible and quiet competing movement, type or music. See docs/directing.md under Edit across a change.
Film craft 66, 9, 61.

## phrasing · интонация, интонации, выразительность, логическое ударение, подача голоса, intonation, prosody, voice direction

Give the sentence a natural stress and a place to breathe. Keep words that belong together in one recording. Read both lines together and check the measured pause. See docs/sound.md under Shape a spoken passage.
Film craft 4, 61, 44.

## transitions · переходы

Establish the relationship before choosing an effect. For story continuity see editing. For the timing on either side see rhythm.
Film craft 52, 3, 61, 48. Fields in `skills/agentic-screencast/references/transitions.md`.

## sound · звук, музыка

Film craft 61, 44, 63.

## vertical · вертикальный, вертикальный ролик

Check the result at phone width, including any player controls.
Film craft 35, 51, 53, 58, 60. Fields in `skills/agentic-screencast/references/vertical.md`. Optional example in `example/motion/vertical-reel.md`.

## capture

Film craft 19, 21, 22, 29, 42, 55.

## stills

Film craft 37, 57, 31, 14.

## theme

Film craft 10, 32, 38, 62.

## numbers · данные, числа, график

Film craft 56, 33, 2.

## capacity · нагрузка, производительность

Film craft 12, 56, 2.

## coverage · полнота, все функции

Film craft 27, 41, 40.

## product-demo · демонстрация, показ продукта, demo, walkthrough

Show the starting state, action and an observable outcome. Keep unrelated detail still. Label a reconstruction. For measured performance see capacity. For an explicitly complete inventory see coverage.
Film craft 40, 41, 64, 65. Fields in `skills/agentic-screencast/references/capture.md`. Optional example in `example/live-capture.mjs`.

## explainer · объяснение, урок, lesson

Film craft 64, 3, 4, 41, 13, 65.

## overview · обзор, обзор возможностей, обзор направлений, сравнение вариантов, концепции, explore options, compare options

Establish what prompted the choice before introducing an option. Keep the original scope and the author’s proposals in view. Explain each option before its example. Say what the evidence changes and why the next option matters. Flag missing evidence to the lead agent. See docs/scenario-playbook.md under Build the argument before the shots.
Film craft 64, 3, 2, 65.

## pitch · питч, презентация идеи, обоснование

Is the audience exploring, choosing, backing a proposal or learning a product? See overview for open choices. For a proposal name the commitment, supporting evidence and what would change the recommendation.
Film craft 49, 4, 56, 40, 65, 2. Fields in `skills/agentic-screencast/references/slides.md`. Optional example in `example/idea-video.md`.

## brief

Film craft 26, 15, 49, 11.

## audience

Film craft 49, 26, 3, 57.

## opening · как начать, как начать ролик, с чего начать, начало, вступление, введение, преамбула, контекст, предпосылки, с чего начать рассказ, вводные, intro, how to start, introduction

Start where the audience can follow without the brief. Establish why the next moment matters. See docs/scenario-playbook.md under Write for a listener.
Film craft 64, 3, 49, 65.

## hook · хук, зацепка, как заинтересовать

Choose an image, action, sound or line that earns attention and leads into the story. Keep the context needed to understand it.
Film craft 64, 1, 65.

## coherence · связность, связность повествования, связность текста, логика рассказа, пропущено объяснение, рваный рассказ, логические переходы, missing premise, flow, cohesion

Read the continuous narration. Include both neighbours for a local edit. Stop before the conclusion. If a different conclusion would fit, restore the premise or keep both options open.
Film craft 3, 4, 64, 65. Fields in `docs/directed-scenes.md`. Optional example in `example/technical-views/cycle-story.md`.

## language · стиль речи, естественный язык, формулировки, закадровая речь, неестественная речь, без ведущего, plain narration

In a neutral explanation, lead with the subject. Replace a staged question or a promise to explain with the observation itself. Keep an intentional host or dialogue.
Film craft 4, 44, 49. Fields in `skills/agentic-screencast/references/voice.md`. Optional example in `example/technical-views/interface-boundary-story.md`.

## narration · диктор, озвучка, речь, voiceover

Read the passage without pictures. Clarify a pronoun or supply the missing premise before changing timing. For vocal emphasis see phrasing.
Film craft 4, 16, 44, 56. Fields in `skills/agentic-screencast/references/voice.md`. Optional example in `example/technical-views/light/story.md`.

## handoff

Film craft 47, 39, 14, 31, 57.

## debugging

Film craft 23, 29, 22, 38, 47.

## material

Film craft 30, 43, 42, 28, 2.

## research · источники, исследование

Keep the source and uncertainty with the claim. Show which observation would reverse the recommendation.
Film craft 56, 2, 11, 41, 3. Fields in `skills/agentic-screencast/references/slides.md`. Optional example in `example/idea-video.md`.

## technical · архитектура, код, architecture

Follow one real input through its owner and receiver. Change just that input to expose the branch.
Film craft 3, 18, 33, 56, 60. Fields in `docs/atlas.md`. Optional example in `example/technical-views/decision-story.md`.

## hold

Keep the cause and outcome in one view. Use @hold then @with for the full spoken interval.
Film craft 9, 18, 33, 50. Fields in `docs/atlas.md`. Optional example in `example/technical-views/policy-story.md`.

## landing · лендинг

Give the page a useful poster and one self-contained action or story beat. Export captions beside chapters.
Film craft 49, 40, 43, 61, 65. Fields in `skills/agentic-screencast/references/web.md`. Optional example in `example/storytelling/story.md`.

## cinematic

Use named subjects when the event, framing and speech need independent timing.
Film craft 43, 66, 52, 63, 61. Fields in `docs/cinematic.md`. Optional example in `example/motion/mechanism-data.md`.

## reveal

Uncover the consequence after the subject is recognizable.
Film craft 40, 59, 66. Fields in `docs/cinematic.md`. Optional example in `example/motion/masked-reveal.md`.

## transformation

Preserve one landmark across the change.
Film craft 3, 52, 66. Fields in `docs/cinematic.md`. Optional example in `example/motion/transformation-continuity.md`.

## assembly

Film craft 9, 59, 66.

## proof

Film craft 56, 2, 18, 33.

## mechanism

Move only what the operation changes. Keep the owner visible.
Film craft 3, 18, 9, 66. Fields in `docs/cinematic.md`. Optional example in `example/motion/mechanism-data.md`.

## contrast

Keep both states on the same scale while their difference appears.
Film craft 33, 56, 43, 18. Fields in `docs/cinematic.md`. Optional example in `example/motion/kinetic-typography.md`.

## reel

Film craft 64, 58, 35, 65, 66.

## release · релиз

Film craft 2, 41, 40, 64, 65.

## story · немая афиша, silent poster, сюжет, история, драматургия, повествование, storytelling, narrative

Find the change that gives the whole film a point. Group parallel ideas by what distinguishes them. Let the decisive moment address the opening. See docs/scenario-playbook.md under Shape the whole film. A silent poster can hold a single subject while light or a line of type changes the reading. If time adds nothing, hold the image. Keep the important action legible without speech.
Film craft 1, 2, 4, 40, 41, 64, 65. Fields in `docs/atlas.md`. Optional example in `example/storytelling/story.md`.
