import { storyboardSchema, type Storyboard } from "./storyboard.ts";

export type VerifiedProjectRow = { goal: string; storyboard: string; insights: string };
export type ReportedProjectRow = { goal: string; storyboard: string; views: number; shares: number; email: string };
export type ViewReading = { source: string; views: number; shares?: number | null; observedAt: number };

export function starterOutcomeAnalysis(input: {
  storyboard: Storyboard;
  views: number;
  shares: number | null;
  source: "meta" | "creator_reported";
  change?: string;
  skipRate?: number | null;
}) {
  const { storyboard, views, shares, source, change, skipRate } = input;
  const counts = `${views.toLocaleString()} ${source === "meta" ? "Instagram-verified" : "creator-reported"} views${shares === null ? "" : ` and ${shares.toLocaleString()} ${source === "meta" ? "Instagram-verified" : "creator-reported"} shares`}`;
  const defaultContext = source === "meta" ? "Insights can lag the live post." : "These counts have not been verified with Instagram.";
  const skipContext = source === "meta" && typeof skipRate === "number" && Number.isFinite(skipRate) && skipRate >= 0 && skipRate <= 100
    ? ` Instagram estimates ${skipRate.toLocaleString(undefined, { maximumFractionDigits: 1 })}% of initial views skipped in the first 3 seconds.` : "";
  const withChange = `This Reel has ${counts}.${skipContext} ${change || defaultContext}`;
  const observation = withChange.length <= 300 ? withChange : `This Reel has ${counts}.${skipContext} ${defaultContext}`;
  const [opening, ...later] = storyboard.shots;
  const unchanged = later.length ? `Keep ${later.map((shot) => shot.label).join(" and ")} the same. ` : "Keep the rest of the Reel as similar as possible. ";
  return {
    observation,
    hypothesis: `The planned ${opening.label.toLowerCase()} opening may make "${storyboard.hook}" easier to understand. Views and shares alone cannot show whether it helped.`,
    nextTest: `${unchanged}Refilm the opening (${opening.label}) with a clearer first visual, then compare views and shares after the same number of days.`,
  };
}

export function describeViewChange(readings: ViewReading[]): string | null {
  if (readings.length < 2) return null;
  const [latest, previous] = readings;
  if (latest.source !== previous.source || latest.observedAt <= previous.observedAt ||
    !Number.isInteger(latest.views) || !Number.isInteger(previous.views) || latest.views < 0 || previous.views < 0 ||
    latest.views === previous.views) return null;
  const label = latest.source === "meta" ? "Instagram's verified view count" : "The creator-reported view count";
  const change = Math.abs(latest.views - previous.views).toLocaleString();
  return latest.views > previous.views
    ? `${label} rose by ${change} between the last two readings (${previous.views.toLocaleString()} to ${latest.views.toLocaleString()}).`
    : `${label} was revised down by ${change} between the last two readings (${previous.views.toLocaleString()} to ${latest.views.toLocaleString()}).`;
}

export function describeShareChange(readings: ViewReading[]): string | null {
  if (readings.length < 2) return null;
  const [latest, previous] = readings;
  if (latest.source !== previous.source || latest.observedAt <= previous.observedAt ||
    !Number.isInteger(latest.shares) || !Number.isInteger(previous.shares) ||
    (latest.shares ?? -1) < 0 || (previous.shares ?? -1) < 0 || latest.shares === previous.shares) return null;
  const label = latest.source === "meta" ? "Instagram's verified share count" : "The creator-reported share count";
  const change = Math.abs((latest.shares ?? 0) - (previous.shares ?? 0)).toLocaleString();
  return (latest.shares ?? 0) > (previous.shares ?? 0)
    ? `${label} rose by ${change} between the last two readings.`
    : `${label} was revised down by ${change} between the last two readings.`;
}
export type VerifiedPattern = {
  hook: string;
  shots: Array<{ label: string; overlay: string }>;
  views: number;
  shares: number;
  shareRate: number;
  skipRate: number | null;
};

const niches = [
  ["fitness", /gym|fitness|lifting|bench|squat|deadlift|workout|treadmill|exercise/i],
  ["food", /cook|recipe|food|meal|baking|chef|restaurant/i],
  ["study", /study|revision|student|learn|university|exam|productivity/i],
  ["style", /fashion|style|outfit|clothes|wardrobe|makeup|beauty/i],
  ["travel", /travel|trip|holiday|hotel|city|destination/i],
  ["business", /business|startup|founder|client|shop|service/i],
] as const;

function nicheTags(goal: string): Set<string> {
  return new Set(niches.filter(([, expression]) => expression.test(goal)).map(([name]) => name));
}

export function selectVerifiedPatterns(goal: string, rows: VerifiedProjectRow[]): VerifiedPattern[] {
  const current = nicheTags(goal);
  if (!current.size) return [];
  const candidates = rows.flatMap((row) => {
    if (![...nicheTags(row.goal)].some((tag) => current.has(tag))) return [];
    try {
      const storyboard = storyboardSchema.parse(JSON.parse(row.storyboard));
      const insights = JSON.parse(row.insights) as { views?: unknown; shares?: unknown; skipRate?: unknown };
      const { views, shares } = insights;
      if (typeof views !== "number" || !Number.isFinite(views) || views < 500 || typeof shares !== "number" || !Number.isFinite(shares) || shares < 10) return [];
      return [{
        hook: storyboard.hook,
        shots: storyboard.shots.map(({ label, overlay }) => ({ label, overlay })),
        views, shares, shareRate: Number((shares / views).toFixed(4)),
        skipRate: typeof insights.skipRate === "number" && Number.isFinite(insights.skipRate) && insights.skipRate >= 0 && insights.skipRate <= 100 ? insights.skipRate : null,
      }];
    } catch { return []; }
  });
  return candidates.sort((a, b) => b.shareRate - a.shareRate || b.shares - a.shares).slice(0, 3);
}

export type ReportedPattern = { shots: string[]; reportedViews: number; reportedShares: number; reportedShareRate: number };

export function selectReportedPatterns(goal: string, rows: ReportedProjectRow[]): ReportedPattern[] {
  const current = nicheTags(goal);
  if (!current.size) return [];
  const candidates = rows.flatMap((row) => {
    if (![...nicheTags(row.goal)].some((tag) => current.has(tag))) return [];
    if (!row.email || !Number.isInteger(row.views) || row.views < 500 || !Number.isInteger(row.shares) || row.shares < 10 || row.shares > row.views || row.shares / row.views < .01) return [];
    try {
      const storyboard = storyboardSchema.parse(JSON.parse(row.storyboard));
      return [{ email: row.email.trim().toLowerCase(), shots: storyboard.shots.map(({ label }) => label), reportedViews: row.views, reportedShares: row.shares, reportedShareRate: Number((row.shares / row.views).toFixed(4)) }];
    } catch { return []; }
  });
  // One example per entered email limits repetition, but emails are unverified.
  const byEmail = new Map<string, typeof candidates[number]>();
  for (const candidate of candidates) {
    const previous = byEmail.get(candidate.email);
    if (!previous || candidate.reportedShareRate > previous.reportedShareRate) byEmail.set(candidate.email, candidate);
  }
  if (byEmail.size < 3) return [];
  return [...byEmail.values()]
    .sort((a, b) => b.reportedShareRate - a.reportedShareRate || b.reportedShares - a.reportedShares)
    .slice(0, 3)
    .map(({ shots, reportedViews, reportedShares, reportedShareRate }) => ({ shots, reportedViews, reportedShares, reportedShareRate }));
}
