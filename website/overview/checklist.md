# Film checklist

Optional production notes for this overview. The author chose which evidence to keep. To verify an export, use the matching source, report and film.

## 1. Brief — `brief.md`

- [x] Every dimension of the brief has an answer and its source (owner, inferred from …, default); the
      audience is named. — brief.md, one row per dimension with its source.

## 2. Evidence

- [x] The capability table (or, for a film without a product, the material table with licences): every
      line has a scene or a reason to leave it out; the strongest result gets the strongest shot. — brief.md: every row of website/landing-base/features.md has a scene or a reason.

## 3. Story and the owner's agreement

- [x] The narration is one continuous text, read aloud: the claim in the first seconds, one next step
      at the end; film craft and the playbook's genre section read.
- [x] The bilingual source and look are identified in brief.md. The selected landing excerpts use no audio.

## 4. Material

- [x] Takes recorded with `recordTake` in their scene's theme, each with its `.marks.json` and a
      checked moving-frame budget; downloaded files credited. — Current ru/en captures and marks are
      present; an `mpdecimate` probe of cursor-moving spans exceeds film craft's 12 unique frames/s
      floor. Longer still holds are excluded from that motion measure. Credits are in assets/CREDITS.md.

## 5. Scenario

- [x] `agentic-screencast build --check story.md` illustrates a read-only preview. The selected excerpts need their own checks. The overview keeps separate language variants and control frames.

## 6. Draft

- [x] Checked the current source and material with the free `stub` pacing before clip export.
      — `build --keys-only` completed every scene in ru and en; scenario control frames were generated.
      A full current draft MP4 and new visual viewing are not claimed: the owner asked to avoid
      further video inspection, and earlier unit-level observations cover only their own scenes.

## 7. Final

- [ ] The selected silent excerpts and posters are built locally from current scenes, with the five
      unsuitable scenes absent from portrait media. Verify their public media URLs and editorial
      readability before treating the final page as accepted; new visual viewing remains open under
      the owner's current direction. No standalone long film or paid voice is needed.

## 8. Handoff

- [ ] The silent clips and posters are available to the landing build locally; publish their exact
      files with the required credits and hand the page to the owner, naming the limit from skipping
      new visual inspection.

Use the [topic index](../../skills/agentic-screencast/references/topics.md) and [film craft](../../docs/film-craft.md) for individual techniques and rules.
