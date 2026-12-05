export type VideoProvenance = { mediaSource: "recycled" | "text-only-fallback"; sourceVideoIds: string[] };

/** Failed workers must leave a retryable result, never an indefinite spinner. */
export function preparedVideoTimeout(status: string, updatedAt: number, now: number): string | null {
  const limit = status === "planning" ? 2 * 60_000 : status === "queued" ? 10 * 60_000 : status === "rendering" ? 30 * 60_000 : null;
  if (limit === null || now - updatedAt <= limit) return null;
  return status === "queued" ? "The video runner did not start in time. Please try again. Your research is still available."
    : "Video preparation timed out. Please try again.";
}

/** Accept only IDs selected from the scanned account, never arbitrary URLs. */
export function parseVideoProvenance(source: string | null, idsHeader: string | null, eligible: string[]): VideoProvenance | null {
  const ids = idsHeader ? idsHeader.split(",") : [];
  if (source === "text-only-fallback") return ids.length ? null : { mediaSource: source, sourceVideoIds: [] };
  if (source !== "recycled" || ids.length < 1 || ids.length > 6 || new Set(ids).size !== ids.length ||
    ids.some((id) => !/^\d{10,24}$/.test(id) || !eligible.includes(id))) return null;
  return { mediaSource: source, sourceVideoIds: ids };
}
