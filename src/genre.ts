import type { CinematicDirection } from "./cinematic.js";

export const CINEMATIC_GENRES = ["product-demo", "pitch", "trailer", "explainer", "release", "reel"] as const;
export type CinematicGenre = typeof CINEMATIC_GENRES[number];

export const GENRE_DIRECTIONS: Record<CinematicGenre, CinematicDirection> = {
  "product-demo": "product-cinema",
  pitch: "pitch",
  trailer: "vertical-burst",
  explainer: "technical",
  release: "pitch",
  reel: "vertical-burst",
};
