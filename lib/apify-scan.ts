import { env } from "cloudflare:workers";
import type { TrendItem } from "@/lib/trend-score";
import { reelsToTrends, type ApifyReel } from "@/lib/reel-trends";

// Public reel data via an Apify actor (no Instagram login, no account actions). Swap the actor with APIFY_REELS_ACTOR.
const defaultActor = "scrapesmith~instagram-reels-scraper";

/** Fetch each listed creator's last 12 reels through Apify and score them. Needs APIFY_TOKEN. */
export async function scanCreators(niche: string, handles: string[]): Promise<{ rows: TrendItem[]; reels: number }> {
  const token = env.APIFY_TOKEN?.trim();
  if (!token) throw new Error("APIFY_TOKEN is not set.");
  const actor = env.APIFY_REELS_ACTOR?.trim() || defaultActor;
  const response = await fetch(`https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?timeout=240`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ usernames: handles, resultsLimit: 12 }),
    signal: AbortSignal.timeout(250_000),
  });
  if (!response.ok) throw new Error(`Apify returned HTTP ${response.status}.`);
  const reels = await response.json() as ApifyReel[];
  return { rows: reelsToTrends(niche, Array.isArray(reels) ? reels : []), reels: Array.isArray(reels) ? reels.length : 0 };
}
