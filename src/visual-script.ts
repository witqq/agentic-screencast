import { readFile } from "node:fs/promises";
import { reviewCompositions } from "./provider/report.js";
import { resolveSpeechAnchor } from "./report-composition.js";
import { speechPlan } from "./speech-plan.js";
import { cinematicMeasuredTiming, planCinematicFilm } from "./cinematic.js";
import { estimatedSpeech } from "./scene-timing.js";
import { verifyDeliveryReport } from "./delivery.js";
import { specOf, toPitch, type Source } from "./source.js";
import type { VoiceData } from "./voice/types.js";

interface Receipt {
  scenes: Array<{id:string; start:number; end:number; frameObservations?: Array<{beat:number; captionText?:string; focusedObjects?:Array<{id?:string; text:string}>}>}>;
  beats: Array<{scene:string; index:number; localStart:number; measuredDuration:number; speech:string; observation:unknown; narration?:unknown}>;
  audit:{measured:{audioStreams:number}};
}

export async function visualScript(path: string, input: Source, options: {
  scene?: string; audience?: boolean; film?: string; voice?: VoiceData;
}) {
  let receipt: Receipt | undefined;
  if (options.film) {
    if (options.voice) throw new Error("Use --voice-json for estimates or --timing-from for an existing film.");
    const report = JSON.parse(await readFile(options.film.replace(/\.[^./]+$/u, "") + ".report.json", "utf8"));
    input = (await verifyDeliveryReport(path, options.film, report)).source;
    receipt = report;
  }
  const selected = input.scenes.filter(s => !options.scene || s.id === options.scene);
  if (!selected.length) throw new Error("Unknown scene: " + options.scene);
  const source = { ...input, scenes: selected };
  const voice = options.voice ?? source.voice;
  const pitch = toPitch(source);
  const speech = speechPlan(source, options.voice);
  const estimated = speech.scenes.map(({ beats }, index) => estimatedSpeech(beats, pitch.scenes[index]!.speechAt,
    Number(voice?.cps ?? pitch.previewCps ?? 15)));
  const timeline = pitch.cinematicFilm && planCinematicFilm(pitch.cinematicFilm, receipt
    ? cinematicMeasuredTiming(receipt.beats)
    : Object.fromEntries(selected.map((s, i) => [s.id, estimated[i]!.ends.map((end, k) =>
      ({ duration: end - estimated[i]!.starts[k]! }))])));
  const scenes = await Promise.all(speech.scenes.map(async (scene, i) => {
    const raw = selected[i]!;
    const staged = pitch.scenes[i]!;
    const directed = timeline?.scenes[i];
    const actual = receipt?.scenes.find(s => s.id === scene.id);
    const measured = receipt?.beats.filter(b => b.scene === scene.id);
    const estimate = estimated[i]!;
    const captions = staged.captions ?? source.captions;
    const caption = staged.effects.caption as {from?:number} | undefined;
    const burned = captions?.style !== "none" && (captions?.everywhere || (caption?.from ?? 1.4) < (staged.duration ?? estimate.spoken));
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
        target:event?.target, motion:event?.motion, mark:event?.mark, clipAt:event?.clipAt,
        observation:beat?.observation, captionSamples:actual ? snippets : undefined };
    });
    const duration = actual ? actual.end - actual.start : directed?.duration ?? staged.duration ??
      (scene.beats.length ? estimate.spoken + (staged.tail ?? pitch.tail ?? 0.4) : undefined);
    const fields = specOf(raw, source.providers ?? {}).shown ?? [];
    const authoredText = Object.fromEntries(fields.flatMap(key => raw.fields[key] ? [[key,raw.fields[key]]] : []));
    if (options.audience) return {id:scene.id, duration, spans,
      authoredText: Object.keys(authoredText).length ? authoredText : undefined };
    return { id:scene.id, provider:raw.provider, kind:directed?.kind ?? raw.kind, duration,
      material:raw.fields.report ?? raw.fields.page ?? raw.fields.file, target:raw.fields.target,
      captions, compositions, spans, events:directed?.events, camera:directed ? undefined : raw.fields.overlay,
      stills:raw.fields.stills, state:raw.fields.focus, transition:raw.fields.transition };
  }));
  return { timing: receipt ? "measured" : "estimated", timebase: "scene seconds",
    ...(options.audience ? { scope: receipt ? "Narration probes, sampled captions and object text. Authored fields describe source material. Check final framing and sound."
      : "Planned speech, captions and authored fields. Page content, occlusion and final mix require playback." } : {}), scenes };
}
