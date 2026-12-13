# Film a decision and a lifecycle

For all paired examples, put this directory in a project with `agentic-report@0.25.0` and `agentic-screencast@3.0.0` installed. Run `node prepare.mjs` here to copy the additional Report sources for dispatch, the interface boundary, the print shop and the water log. Existing sources are kept. For decision and lifecycle use the original sources as described below.

```sh
agentic-report inspect policy.md --composition boundary --at b2+1
agentic-screencast script --source policy-story.md --visual --scene threshold
agentic-screencast frames --source policy-story.md --scene threshold --at @equality --out price.png
agentic-screencast build policy-story.md --out policy.mp4 --summary
agentic-screencast script cycle-story.md --visual --audience
```

The price example checks 19, 20 and 21 prints. The exact comparison in `price.mjs` explains the switch. Try changing just the comparison to a strict inequality in a private copy and compare the total at 20. The water log separates a ten-litre reduction in storage from a thirty-litre withdrawal. Both scenarios include captions with silent draft timing. For a page player that displays an external track, set the burned style to `none` while keeping `srt: true`.

For the standalone shadow model, run `agentic-screencast build story.md --out shadow.mp4` from `light/`. To use the recorded action, run `node capture.mjs` there and build `take.md`. These two inputs need no Report installation. The page changes with the film clock. The take records an actual click.

Install Agentic Report 0.22.0 or newer (`npm install --save-dev agentic-report@0.25.0`) for the `decision` and `lifecycle` examples. In a film project with both packages installed, copy the two Markdown files from Report's `examples/directed-change-event/technical-views/` and both `*-story.md` files from this directory into the same folder. Run:

```sh
agentic-screencast build decision-story.md --out decision.mp4
agentic-screencast build lifecycle-story.md --out lifecycle.mp4
```

The scenarios use silent timing and Russian captions. Each report source also builds directly with the Report CLI, for example `agentic-report build decision.md --output decision.html`. The branch example follows the two possible addresses returned by Report's compositionAddress. The lifecycle follows a value until compositionFrame delivers it.


## Layers, an interface contract, and an authored page

With both tools installed, copy `dispatch.md` and `interface-boundary.md` from Report's `examples/directed-change-event/technical-views/`, then copy their corresponding `*-story.md` sources from here. Build either story with `agentic-screencast build <story> --out <file.mp4>`. The same Report sources also build to standalone HTML. The first pair moves a value between participant lanes. The second keeps the input recognizable while the two adapter policies produce different results.

Copy `guided-story.md`, `guided-interface.html` and `capture-guided.mjs` into an editable directory that can import the installed `agentic-screencast/capture`. The page works directly in a browser. Run `node capture-guided.mjs` to record a real action on the illustrative page and retain the generated marks. Then run `agentic-screencast build guided-story.md --narration silent --out guided.mp4`. Its first scene stages the mechanism under the screenplay clock. Its second scene uses the actual clicked control and the result observed by the recorder. For a live product, replace the fixture and action with an authorized real take.
