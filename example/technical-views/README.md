# Film a decision and a lifecycle

Install Agentic Report 0.22.0 or newer (`npm install --save-dev agentic-report@0.22.0`) for the `decision` and `lifecycle` examples. In a film project with both packages installed, copy the two Markdown files from Report's `examples/directed-change-event/technical-views/` and both `*-story.md` files from this directory into the same folder. Run:

```sh
agentic-screencast build decision-story.md --out decision.mp4
agentic-screencast build lifecycle-story.md --out lifecycle.mp4
```

The scenarios use silent timing and Russian captions. Each report source also builds directly with the Report CLI, for example `agentic-report build decision.md --output decision.html`. The branch example follows the two possible addresses returned by Report's compositionAddress. The lifecycle follows a value until compositionFrame delivers it.
