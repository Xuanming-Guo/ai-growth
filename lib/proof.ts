import { median, trendScore } from "./trend-score.ts";

// UK paid-social CPM band, £ per 1,000 views (Awin, "How much does influencer marketing cost in the UK?").
// ponytail: one fixed band for every niche; split by niche once there is real deal data.
export const cpmLow = 5;
export const cpmHigh = 15;
export const cpmSource = { label: "Awin UK influencer cost guide", url: "https://www.awin.com/gb/sector-insights/uk-influencer-marketing-cost" };

export type ProofInput = { views: number[]; bestUrl?: string; bestHook?: string };
export type Proof = { reelsCount: number; usualViews: number; bestViews: number; score: number; usualWorth: [number, number]; bestWorth: [number, number] };

const worth = (views: number): [number, number] => [Math.round(views / 1000 * cpmLow), Math.round(views / 1000 * cpmHigh)];

/** Usual = median of recent posts; best = top post; score = best / usual. Needs at least 3 posts. */
export function buildProof(views: number[]): Proof | null {
  const clean = views.filter((value) => Number.isFinite(value) && value >= 0).map(Math.round);
  if (clean.length < 3) return null;
  const usualViews = median(clean), bestViews = Math.max(...clean);
  if (usualViews < 1) return null;
  return { reelsCount: clean.length, usualViews, bestViews, score: trendScore(bestViews, usualViews), usualWorth: worth(usualViews), bestWorth: worth(bestViews) };
}

/** "12k", "1.2m", "3,400" -> number; anything else -> NaN. */
export function parseCount(raw: string): number {
  const clean = raw.trim().toLowerCase().replace(/,/g, "");
  const match = /^(\d+(?:\.\d+)?)([km])?$/.exec(clean);
  return match ? Math.round(Number(match[1]) * (match[2] === "m" ? 1_000_000 : match[2] === "k" ? 1_000 : 1)) : NaN;
}

/** The pitch a creator sends when no AI is available: leads with the proof, asks for one small test. */
export function templatePitch(handle: string, brand: string, proof: Proof, bestHook: string, why = ""): { message: string; followUp: string } {
  const hook = bestHook ? ` ("${bestHook}")` : "";
  const clean = why.trim().replace(/[.!]+$/, "");
  const fit = clean ? ` ${clean.charAt(0).toUpperCase()}${clean.slice(1)}.` : "";
  return {
    message: `Hi ${brand} team, I'm @${handle}. I already use and like ${brand}.${fit} My posts usually get around ${proof.usualViews.toLocaleString("en-GB")} views, and my best recent one${hook} got ${proof.bestViews.toLocaleString("en-GB")}, ${proof.score}x my normal. I'd love to make one post for ${brand} in that same format. Could we try a single paid post first and see how it performs?`,
    followUp: `Hi again, just following up on my note about a post for ${brand}. Happy to send the stats from my best reel if useful.`,
  };
}
