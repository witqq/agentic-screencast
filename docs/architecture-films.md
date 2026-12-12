# Teach an architecture through a concrete execution

An architecture film succeeds when its viewer can explain the components' responsibilities, trace a concrete operation through the real functions and locate the place to change. A clean export, a diagram with arrows or highlighted words proves none of those. Timing/count observations marked `advisory: true` remain visible without blocking lint/handover. For an instrumented code tour, use the actual sources, the beat observations and the independent engineering explanation. Declare required visual evidence in the narration paragraph. The renderer measures focus in the delivered composite. A failed or unsupported claim stays open until the source or tool supplies evidence.

For a PR, first group the decisions in the complete base-to-head change. Give each different mechanism an input that actually exercises it. At a class's first call, say what it owns, who invokes it and when, what it passes to the next participant, and which result the user can see. For an interface, introduce the consumer and the implementation chosen in this path. End a chapter at an observable result; begin its dependent chapter with that result as input. For unrelated decisions, start the next chapter with its own question. Explain a design choice through its constraint and observable consequence, and say when intent cannot be recovered from the source.

Questions about which code can reach a call or which callers depend on a change were documented by LaToza and Myers. Architectural decision records capture the context, decision and consequences. Experiments on multimedia explanations studied spatial and temporal proximity of words and pictures. The recommendation here is to place the expression and its explanation in the same beat and let readers predict contrasting outcomes before revealing them. [Program comprehension study](https://memphis-cs.github.io/comp-7085-8085-2012-fall/papers/LaToza2010ICSE.pdf), [arc42 architectural decisions](https://docs.arc42.org/section-9/), [Mayer and Moreno](https://doi.org/10.1023/A:1013184611077).

## Give the explanation something to do

Choose an operation the audience cares about, with an actual input, intermediate representation and result. For an edit, show which fields change and which owner keeps the original. For a read, show where its value comes from and which context resolves it. For an event, show who schedules it, what crosses the boundary and which consumer receives it. State what the event does and what it does not prove: notification is not completed rendering.

Carry the example through real file and function names. Show the pertinent arguments, returned value and stored form, rather than a type name alone. Distinguish a call edge, data flow, ownership and dependency; a connector labelled “next” cannot express all four. Include a file/function locator inside the filmed picture when the viewer needs to find that code; a source paragraph outside the target will not be filmed.

Use a diagram when topology, branching, containment, responsibility or causality matters. A list of independent components is better served by a list or table. A general box named “Model” under five paragraphs does not teach its storage, reads, mutation and event API. Give those paragraphs their corresponding changing representation, actual operation and result.

## Choose a view the reader can use

Introduce the task, the part of the system that owns it and the resulting behavior. A recognizable product action can make the opening concrete. Write for an engineer following the implementation. At the call that depends on existing architecture, briefly explain the unfamiliar responsibility or contract that makes the call intelligible. For instance, identify who owns the value or which implementation answers this request, then return to the concrete argument and result. Use the audience's stated knowledge to set the depth.

| Reader's question | View and reading direction |
| --- | --- |
| Who owns the state? | Group the stored value with its owner; keep callers outside the boundary. |
| Who calls whom and gets the result? | Follow a sequence down the page with stable participant columns and distinctly labelled calls and returns. |
| Why does this input take a different path? | Place the tested predicate at the fork, label each exit with a concrete input, and carry both paths to their outcomes. |
| How can one object change over time? | Draw its states with event-labelled transitions. |
| Which fields change shape? | Align the input and output values, preserving field names and showing the changed values side by side. |

For example, a cache hit and miss may involve the same three participants. An ownership map alone hides why the database runs only on a miss. Keep the map as a locator, then show two reads with the same key and different cache contents. Label the call with the key, the return with its value, and put the actual conditional beside that fork. Include only operations the source confirms.

Align peers, group by responsibility, reserve one accent for the active path, and place each label on its own connection. Keep an object's name and position recognizable across views. When edges cross labels or multiple directions compete, split the question into two views sharing an anchor. Read every visible link at the intended size as a sentence with a sender, operation or value, and recipient. At each code excerpt locate the file and symbol, identify the caller on the map, follow the concrete input to the next owner, and show where the user sees the result.

For film, establish the participants before the first transfer. Keep the receiving object, arrowhead and code locator visible through the settled reading beat. Use the named cue, caption text and build observations to check the receiving object at delivery and the transition to the next call. A human can pause on delivery to trace the value. Agent preview follows the [media permissions](workflows.md#technical-verification-and-handoff). If the viewer has to reconstruct a clipped label or guess which of two lines moved, reframe or split that shot.

The installed Report skill's **Match the question to the representation** table (in `skills/agentic-report/references/architecture-films.md` within the Report package) is the common authoring guide for pages and films. In a film, establish the predicate and both outcomes before tracing one branch; for a lifecycle, hold the object identity and change the state when the event is spoken. Use lifelines for ordered calls, a grouped map for owners, aligned values for transformations, and a table for dense pairwise lookup. Use a `report` scene with the same Markdown; bind a named composition when its changes follow narration beats. Check the installed compiler's schema before choosing a new kind.

These distinctions draw on [C4 component diagrams](https://c4model.com/diagrams/component), [C4 dynamic diagrams](https://c4model.com/diagrams/dynamic), [sequence notation](https://mermaid.js.org/syntax/sequenceDiagram.html), [state notation](https://mermaid.js.org/syntax/stateDiagram.html), and the [controlled node-link/matrix comparison](https://mohammad.ghoniem.info/research/ivs-usability-2005.pdf). The study informs the choice between following a path and looking up adjacency; the proposed film staging is an authoring recommendation.

The [decision and lifecycle film examples](../example/technical-views/README.md) use the same two sources as the standalone reports.

## Clear technical explanations

Apply these rules to authored prose, narration, captions and code explanations. Give the reader or viewer the context the authors shared while doing the work.

1. State the task and what the person will understand or be able to do.
2. Introduce each entity and unfamiliar term before using it. Explain its purpose, not only its expanded name.
3. Name the actor and action. Prefer a precise verb: "The session stores the matrix."
4. Develop ideas in an order the viewer can follow. Let each paragraph or beat answer a question and connect to the next. Use complete, connected sentences.
5. Use the same term for the same entity. Preserve actual class, method, field and command names.
6. Follow the initial state, operation and result in order. Put a condition before its action and make cause and effect explicit.
7. For a component, show its inputs, owned state, computation and recipient. Explain its responsibility instead of paraphrasing code lines.
8. Match each non-obvious mechanism to a concrete example when it helps explain the code. Show values before and after with the relevant real lines. Connect examples when the underlying mechanism has a meaningful link.
9. Remove filler, repetition and bureaucratic phrases. Retain the reasons, limitations, intermediate relations and context needed for understanding.
10. Do not invent facts. Distinguish observed behavior from assumptions and preserve material uncertainty and qualifications.

Before handoff, check that the person can tell who acts, where the data comes from and why each operation exists without reading the conversation. For Russian, use natural grammar and full sentences; do not mechanically import English word limits or grammar rules. Diagrams, tables and code support the explanation rather than replacing its missing context. These are authoring rules, not a claim of formal ASD-STE100 compliance.

Use the native code scene with a file and lines, or generate HTML with `code-fragment --file source.ts --lines 3-10`. Put the excerpt inside a named target. Keep stable code for detailed reading. Use `--code-style` on build and handover to check visible syntax colours independently of focus. For standalone compiled HTML, `check-code-page --file page.html` scrolls visible code blocks into view and returns the sampled colour measurements.

## Make the scene develop with the speech

At the spoken action, change the displayed fields, deliver the payload, reveal the branch or show the actual output. Focus the responsible code lines at the same paragraph anchor, then move the emphasis as the subject changes. A precise line focus or mark can be stronger than a stage camera orbit; use a camera or loupe when it makes the selected material readable. Combine them when they tell one event: value movement, receiving owner, corresponding call and dependent result.

Keep a recognizable identity across changes. One scene may hold the topology while a detail changes; another may expand the code to full width, follow a value along a pipeline or compare stored and returned forms. A right-hand detail pane is one arrangement, not the required layout of an architecture film. Change the staging when the viewer's question changes, while preserving names and meaningful visual landmarks.

Start engineering/code films with `midnight` and an explicit dark scheme unless the product, brand or requested look calls for another choice. Apply the same palette to the Report material and the Screencast layer. Keep syntax and labels readable in the settled shot; do not dim the operation the viewer must read. A real light UI keeps its truthful captured appearance inside the surrounding dark film.

## Make technical narration listenable

A readable method on screen does not establish that its narration is understandable.
For Russian synthesis, prepare every English class, method and other technical name
in Cyrillic phonetic spelling, keeping the exact identifier in the displayed code and
captions. Use the dictionary or complete spoken variant described in
[pronunciation](pronunciation.md) before paid synthesis.

Negative example: the picture clearly shows `CanvasStage` calling `getSlideRenderId`,
but both identifiers reach Russian synthesis unchanged. Correct code, readable frames
and synchronized anchors can coexist with distracting or ambiguous pronunciation.
Keep those identifiers on screen and supply their spoken forms separately. Validate prepared text, audio identity and duration in the JSON report. Sound quality outside the measured contract remains a human judgment.

## Use the expressive vocabulary deliberately

Do not reduce “avoid decoration” to “avoid effects.” Existing entrances, depth, transitions, waves, marks, loupes, action glides, thinking states and numerical animation give meaningful changes weight. A moving switch followed by its result explains an interaction. A queue losing its payload on delivery explains a boundary. Depth can separate layers, then settle for reading. Repeated drift behind unrelated narration explains nothing.

Useful staging alternatives are:

- **Action → response:** a pointer reaches the control, a click coincides with `overlay.actions`, its knob or list moves through `glide`, then a toast or changed result confirms the action. Use a real capture for actual product behavior; saved-page actions reconstruct an illustration.
- **Same object before and after:** open on the concrete result or defect, indicate its cause with a local mark and return to that same object after the operation. Keep its identity, rather than cutting from a generic problem card to a generic success card.
- **One cause, several representations:** reveal the common input and show the different outputs together or sequentially, with matching changes. The source remains recognizable while the viewer learns the distinction.

Adapt these combinations to the operation and audience. A combination illustrates a relationship; it does not prescribe the structure of the entire film.

## Buildable real-code example

The architecture-walkthrough example uses the actual Report composition model, browser renderer, page clock and Screencast speech bridge. It varies ownership, pipeline, before/after and diagram/code staging, moves a value, changes concrete bodies and focuses real lines with measured narration. Its preparation helper records actual function results and object identities. Those example values illustrate this tool's behavior; they are not evidence of an unrelated product or a deep copy in its data model.

Adapt the operation, evidence and arrangement to the subject. A teaser may begin on a surprising result; a debugging explanation may reconstruct a failure; a code tour may follow a caller. Use whole-interface orientation when the viewer needs to locate a control or outcome in the product. A map of owners can introduce a mechanism that runs behind the screen.

Keep the architecture map's responsibilities stable while named value slots or a separate example develop. Use short Report `annotate` notes tied to the actual code lines and receiving objects, then hand attention back to the map. `until` follows the measured narration; source code and copy text stay exact. A call, returned data, event and ownership use distinct connection meanings and concrete labels. The screen should explain the shown cause and consequence without voice or subtitles, while narration interprets them without competing with several reading tasks.
