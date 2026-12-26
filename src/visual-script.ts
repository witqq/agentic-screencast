import { readingTime } from "./reading-time.js";
import { DEFAULTS } from "./render.js";
import { readFile } from "node:fs/promises";
import { transitionWindow } from "./assemble.js";
import { reviewCompositions } from "./provider/report.js";
import { resolveSpeechAnchor } from "./report-composition.js";
import { speechPlan } from "./speech-plan.js";
import { cinematicMeasuredTiming, planCinematicFilm } from "./cinematic.js";
import { msg } from "./msg.js";
import { estimatedSpeech, tailForTransition } from "./scene-timing.js";
import { scenePreviews } from "./scene-preview.js";
import { verifyDeliveryReport } from "./delivery.js";
import { eventReceipt, resolveEvents } from "./events.js";
import { specOf, toPitch, type Source } from "./source.js";
import type { VoiceData } from "./voice/types.js";

interface Receipt {
  scenes: Array<{id:string; frames:number; start:number; end:number; frameObservations?: Array<{frame:number; beat:number; captionText?:string; focusedObjects?:Array<{id?:string; text:string}>}>}>;
  beats: Array<{scene:string; index:number; localStart:number; measuredDuration:number; speech:string; observation:unknown; narration?:unknown}>;
  audit:{expected:{fps:number}; measured:{audioStreams:number}};
}

export async function visualScript(path: string, input: Source, options: {
  scene?: string; around?: string; audience?: boolean; film?: string; voice?: VoiceData;
} = {}) {
  let receipt: Receipt | undefined;
  if (options.film) {
    if (options.voice) throw new Error(msg("visualScript.voiceFilm"));
    const report = JSON.parse(await readFile(options.film.replace(/\.[^./]+$/u, "") + ".report.json", "utf8"));
    input = (await verifyDeliveryReport(path, options.film, report)).source;
    receipt = report;
  }
  if (options.around !== undefined && options.scene !== undefined) throw new Error(msg("visualScript.scope"));
  const selected = input.scenes.filter(s => !options.scene || s.id === options.scene);
  if (!selected.length) throw new Error("Unknown scene: " + options.scene);
  const source = { ...input, scenes: selected };
  const voice = options.voice ?? source.voice;
  const pitch = toPitch(source);
  if (options.scene) pitch.selection = {incoming:selected[0]!.incoming, outgoing:selected[0]!.outgoing};
  const preview = scenePreviews(pitch, source.dir, Boolean(options.scene), voice);
  const speech = speechPlan(source, options.voice);
  const estimated = speech.scenes.map(({ beats }, index) => estimatedSpeech(beats, pitch.scenes[index]!.speechAt,
    Number(voice?.cps)));
  const timeline = pitch.cinematicFilm && planCinematicFilm(pitch.cinematicFilm, receipt
    ? cinematicMeasuredTiming(receipt.beats)
    : Object.fromEntries(selected.map((s, i) => [s.id, estimated[i]!.ends.map((end, k) =>
      ({ duration: end - estimated[i]!.starts[k]! }))])));
  // Resolve chapters, automatic transitions and cinematic timing before narrowing the view.
  const center = options.around === undefined ? undefined : selected.findIndex(s => s.id === options.around);
  if (options.around !== undefined && center === -1) throw new Error(msg("build.noScene", { id: options.around }));
  const first = center === undefined ? 0 : Math.max(0, center - 1);
  const window = center === undefined ? speech.scenes : speech.scenes.slice(first, center + 2);
  const scenes = await Promise.all(window.map(async (scene, offset) => {
    const i = first + offset;
    const raw = selected[i]!;
    const staged = pitch.scenes[i]!;
    const directed = timeline?.scenes.find(d => d.id === scene.id);
    const actual = receipt?.scenes.find(s => s.id === scene.id);
    const measured = receipt?.beats.filter(b => b.scene === scene.id);
    // A verified export owns its clock. Before export, event tracks need exactly
    // the same local recordings, clip edits and frame budget as the frame preview.
    const projected = !receipt && staged.eventCues?.length ? preview(i) : undefined;
    const estimate = projected?.timing ?? estimated[i]!;
    const captions = staged.captions ?? source.captions;
    const caption = staged.effects.caption as {from?:number} | undefined;
    const burned = captions?.style !== "none" && (captions?.everywhere || (caption?.from ?? 1.4) < (projected?.duration ?? staged.duration ?? estimate.spoken));
    const compositions = raw.provider === "report" ? await reviewCompositions(source.dir, raw.fields) : [];
    const names = scene.beats.map(beat => beat.moment);
    const resolveCue = (at: string) => resolveSpeechAnchor(at, names, names.length);
    for (const composition of compositions) for (const cue of composition.cues) {
      resolveCue(cue.at!);
      if (cue.until) resolveCue(cue.until);
    }
    const spans = scene.beats.map(({anchor, moment, text, speech, focus}, index) => {
      const previous = scene.beats[index-1]?.focus;
      const sameFocus = Boolean(focus && previous && focus.target === previous.target && focus.expression === previous.expression);
      const actions = compositions.flatMap(composition => composition.cues
        .filter(cue => /^b[1-9]\d*/.exec(resolveCue(cue.at!))?.[0] === anchor)
        .map(cue => ({composition:composition.id,...cue})));
      const beat = measured?.[index];
      const event = directed?.beats[index];
      const start = beat?.localStart ?? event?.start ?? estimate.starts[index]!;
      const end = beat ? start + beat.measuredDuration : event?.end ?? estimate.ends[index]!;
      const snippets = [...new Set(actual?.frameObservations?.flatMap(f => f.beat === index && f.captionText ? [f.captionText] : []) ?? [])];
      const sampledObjects = actual?.frameObservations?.flatMap(frame =>
        frame.beat === index ? frame.focusedObjects ?? [] : []) ?? [];
      const objectText = [...new Set(sampledObjects.map(sample => sample.text.trim()).filter(Boolean))];
      const spoken = receipt ? receipt.audit.measured.audioStreams > 0 && Boolean(beat?.narration)
        : source.audio !== false && Boolean(voice?.engine && voice.engine !== "stub");
      const timing = { start, end, filmStart: actual ? actual.start + start : undefined,
        objectText: objectText.length ? objectText : undefined };
      if (options.audience) return { ...timing, speech: spoken ? beat?.speech ?? speech : undefined,
        captions: actual ? snippets : burned ? [text] : [], externalSubtitle: source.captions?.srt ? text : undefined };
      return { anchor, moment, text, speech:beat?.speech ?? speech, focus:focus ?? null, sameFocus, actions, ...timing,
        ...(staged.eventCues?.length ? { timing: beat || projected?.estimated[index] === false ? "measured" : "estimated" } : {}),
        target:event?.target, motion:event?.motion, mark:event?.mark, clipAt:event?.clipAt,
        observation:beat?.observation, captionSamples:actual ? snippets : undefined };
    });
    const tail = tailForTransition(staged.tail ?? pitch.tail, pitch.scenes[i + 1]?.transition);
    const events = projected?.events ?? resolveEvents(staged, measured ? {
      starts: measured.map(b => b.localStart), ends: measured.map(b => b.localStart + b.measuredDuration),
    } : estimate, source.dir);
    const duration = actual ? actual.frames / receipt!.audit.expected.fps : projected?.duration ??
      (directed ? Math.max(staged.duration ?? 0, directed.duration) :
        scene.beats.length ? Math.max(staged.duration ?? 0, estimate.spoken + tail) : staged.duration);
    const fields = specOf(raw, source.providers ?? {}).shown ?? [];
    const authoredText = Object.fromEntries(fields.flatMap(key => raw.fields[key] ? [[key,raw.fields[key]]] : []));
    if (options.audience) return {id:scene.id, duration, spans,
      ...(events.length ? { events: events.flatMap(event => {
        if (!event.caption) return [];
        const { start, end, text } = event.caption;
        const visible = captions?.style !== "none" && (captions?.everywhere || (caption?.from ?? 1.4) < (duration ?? 0));
        const samples = actual?.frameObservations?.flatMap(f =>
          f.frame / receipt!.audit.expected.fps >= start && f.frame / receipt!.audit.expected.fps < end && f.captionText ? [f.captionText] : []);
        return [{ start, end, captions: actual ? [...new Set(samples)] : visible ? [text] : [],
          externalSubtitle: source.captions?.srt ? text : undefined }];
      }) } : {}),
      authoredText: Object.keys(authoredText).length ? authoredText : undefined };
    // A standalone scene loses both neighbours during parsing. Never promise clear edges there.
    const reading = options.scene ? { status: "isolated" as const } :
      readingTime(actual ?? duration, spans, receipt?.audit.expected.fps ?? pitch.frame?.fps ?? DEFAULTS.fps,
        i > 0 ? staged.transition : undefined, pitch.scenes[i + 1]?.transition);
    const moments = spans.flatMap((span, k) => {
      const name = names[k];
      return name ? [{ name, start: span.start, end: span.end }] : [];
    });
    return { id:scene.id, provider:raw.provider, kind:directed?.kind ?? raw.kind, duration, reading,
      material:raw.fields.report ?? raw.fields.page ?? raw.fields.file, target:raw.fields.target,
      captions, compositions, spans, events:directed?.events ?? (events.length ? eventReceipt(staged.eventCues!, events) : undefined),
      timeline: events.length && duration !== undefined ? { duration, events, moments } : undefined,
      camera:directed ? undefined : raw.fields.overlay,
      stills:raw.fields.stills, state:raw.fields.focus, transition:raw.fields.transition };
  }));
  const seconds = (value: number) => Number(value.toFixed(3));
  const joins = center === undefined ? undefined : scenes.slice(1).map((next, offset) => {
    const previous = scenes[offset]!;
    const incoming = pitch.scenes[first + offset + 1]!;
    const last = previous.spans.at(-1), entry = next.spans[0];
    const transition = incoming.transition;
    const left = receipt?.scenes[first + offset], right = receipt?.scenes[first + offset + 1];
    // Derive the effect from verified inputs, not the optional list of renderer diagnostics.
    const effect = receipt && right && transition && transition.duration > 0
      ? transitionWindow(transition, receipt.audit.expected.fps, right.start) : undefined;
    // Keep silent neighbours intact and cover the full effect even across a very short beat.
    const review = left && right ? {
      start: seconds(Math.min(left.start + (last?.start ?? 0), effect?.at ?? right.start)),
      nextSceneStart: right.start,
      end: seconds(Math.max(left.end, entry ? right.start + entry.end : right.end, effect?.end ?? 0)),
    } : undefined;
    return {
      from: previous.id, to: next.id, chapter: incoming.chapter,
      transition: { kind: transition?.kind ?? "none", seconds: effect ? seconds(effect.duration) : transition?.duration ?? 0,
        filmStart: effect && seconds(effect.at) },
      afterLastBeat: last && previous.duration !== undefined ? seconds(Math.max(0, previous.duration - last.end)) : undefined,
      beforeFirstBeat: entry?.start, review,
    };
  });
  return { timing: receipt ? "measured" : "estimated", timebase: "scene seconds",
    ...(joins && { joins, joinTiming: "Beat margins in scene seconds include transition time. Review windows use film seconds. These timings do not measure acoustic silence." }),
    ...(options.audience ? { scope: receipt ? "Narration probes, sampled captions and object text. Authored fields describe source material. Use review film.mp4 for local export observations."
      : "Planned speech, captions and authored fields. Use review film.mp4 after export. Occlusion cannot be established from text." } : {}), scenes };
}
