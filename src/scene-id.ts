/** Scene IDs become file names in previews and stills. */
export function validSceneId(id: unknown): id is string {
  return typeof id === "string" && Boolean(id.trim()) && !/^(?:\.|\.\.)$|[\\/]/u.test(id) && !id.includes("\0");
}
