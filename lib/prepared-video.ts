export type VideoProvenance = { mediaSource: "recycled" | "text-only-fallback"; sourceVideoIds: string[] };

/** Accept only IDs selected from the scanned account, never arbitrary URLs. */
export function parseVideoProvenance(source: string | null, idsHeader: string | null, eligible: string[]): VideoProvenance | null {
  const ids = idsHeader ? idsHeader.split(",") : [];
  if (source === "text-only-fallback") return ids.length ? null : { mediaSource: source, sourceVideoIds: [] };
  if (source !== "recycled" || ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length ||
    ids.some((id) => !/^\d{10,24}$/.test(id) || !eligible.includes(id))) return null;
  return { mediaSource: source, sourceVideoIds: ids };
}
