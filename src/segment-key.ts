export function sceneForSegmentKey<T extends Record<string, unknown>>(scene: T): T {
  return {
    ...scene,
    // Cinematic joins and audio cues are applied after segment rendering.
    // Their effects on the segment itself are already in duration and fade.
    ...(scene.cinematic !== undefined ? { transition: undefined, music: undefined, sfx: undefined } : {}),
    __at: undefined,
    __render: undefined,
    __layer: undefined,
    cinematic: undefined,
    stills: undefined,
  };
}
