import type { Captions } from "./source.js";
import { msg } from "./msg.js";

export const CAPTION_POSITIONS = ["bottom", "top", "middle", "auto"] as const;

export function validateCaptions(v: Record<string, unknown>): Captions {
  if (v.position !== undefined && !(CAPTION_POSITIONS as readonly unknown[]).includes(v.position))
    throw new Error(msg("source.options", { field: "captions.position", options: CAPTION_POSITIONS.join(" | ") }));
  if (v.look !== undefined && (typeof v.look !== "string" || !["outline", "plate"].includes(v.look)))
    throw new Error(msg("source.captionsLook"));
  if (v.size !== undefined && !(typeof v.size === "number" && v.size >= 0.8 && v.size <= 1.6))
    throw new Error(msg("source.captionsSize"));
  if (v.style !== undefined && (typeof v.style !== "string" || !["bar", "subtitle", "karaoke", "none"].includes(v.style)))
    throw new Error(msg("source.captionsStyle"));
  for (const k of ["everywhere", "srt"]) if (v[k] !== undefined && typeof v[k] !== "boolean")
    throw new Error(msg("source.booleanField", { field: `captions.${k}` }));
  return v as Captions;
}
