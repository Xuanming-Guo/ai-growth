export type CreatorTier = "early" | "growing" | "established" | "unknown";
export type BusinessScope = "single_location" | "regional" | "national" | "unknown";

/** Routing bands based on measured post views, never follower counts or a viral outlier. */
export function creatorTier(medianViews: number | null): CreatorTier {
  if (medianViews === null) return "unknown";
  if (medianViews < 5_000) return "early";
  if (medianViews < 50_000) return "growing";
  return "established";
}

/** Prefer businesses at a plausible geographic scale; an early creator's local list excludes national brands. */
export function businessFit(tier: CreatorTier, scope: BusinessScope): { eligible: boolean; rank: number; label: string } {
  if (tier === "early" && scope === "national") return { eligible: false, rank: 9, label: "Too broad for this local list" };
  if (scope === "unknown" || tier === "unknown") return { eligible: true, rank: 3, label: "Business size unverified" };
  const preferred: Record<Exclude<CreatorTier, "unknown">, BusinessScope> = {
    early: "single_location", growing: "regional", established: "national",
  };
  return scope === preferred[tier]
    ? { eligible: true, rank: 0, label: "Reach and business scale align" }
    : { eligible: true, rank: 1, label: "Possible reach fit" };
}
