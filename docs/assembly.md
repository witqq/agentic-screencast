# Frame budgets and cached assembly

Use this guide if a scene ends early, the streams disagree or assembly fails. Locate the first divergent interval in the build report. Keep reusable recordings and repair the source of the drift before paying for another synthesis.

## One integer timeline

The builder assigns each scene an integer frame count from the material, measured speech, authored duration, [parallel events](staging.md#schedule-events), overlays and transition timing. If a cut moved, inspect the last event, caption and attached sound in the report. Any of them can extend the shot. Compare scene-local event times with the start of the scene in the film, allowing for transition overlap.

The renderer consumes that frame count directly. Derive seconds as `frames / fps`. Applying another ceiling can add an unintended frame because JavaScript evaluates `(498 / 25) * 25` slightly above 498.

Assembly uses those planned frame boundaries for cuts, plain joins and transitions. An MP4 segment's indexed sample count allows an exact segment to be copied without decoding. A segment containing surplus frames is trimmed to the planned range and re-encoded into a separate cached part; the original remains unchanged. A segment shorter than its planned frame count fails rather than receiving invented frames.

Final audio/video muxing copies every video packet. It does not use FFmpeg's `-shortest`: presentation and decoding timestamps differ when H.264 contains B-frames, so termination driven by the audio end can discard pending video packets. Film-wide visual layers use the planned timeline duration rather than the container duration, which may include AAC padding.

The build's `audit.expected` describes the planned timeline. `audit.measured` describes the actual finished streams and chapters. A process exit code alone does not establish a clean stream audit; resolve `audit.issues` before delivery. Use the existing final-film review, not an additional per-scene approval round.

## Recover the failed stage

Keep the scenario, build report, original segments and paid beat recordings. Unchanged prepared speech and voice data preserve the narration cache. Tool source changes invalidate scene-render keys, so a normal full build after a rendering fix may redraw all scenes even though it reuses paid speech.

When only final assembly failed, finish from the report's segment paths and integer scene counts with the corrected assembler. Preserve matching segments and trim only surplus frames. If the finished AAC already has the correct duration and accepted loudness/peak, copy that audio stream into a new candidate MP4 without re-encoding or synthesis. Verify its stream hash and the actual candidate's existing stream/chapter audit before replacing or delivering anything. Copying accepted audio preserves its measured sound level; a new audio encode needs a new measurement.

A cut-only recovery can concatenate bounded segments directly. A film with overlapping transitions, film-wide hits, a look, progress or presenter layers must reconstruct those stages with their original settings; concatenating raw scene caches omits them. A finish-only recovery is not a full build: retain its source report and describe which stages were reused. Refresh timing-dependent stills when corrected scene boundaries move their sampling moments.

Do not pad the final film, stretch its audio, change chapter ends or relax audit tolerance to hide a lost-frame error. Fix the frame budget or the mux step that caused the drift. Never replace cached files or overwrite the original film until the candidate has passed the relevant check.

## Long audio tracks

PCM output is written in bounded chunks. A stereo float32 track at 48 kHz can exceed the filesystem single-write limit in a long walkthrough; splitting the writes preserves every sample and does not shorten the film. The mixer still holds the complete track in memory, so chunked output does not make its memory use independent of duration.
