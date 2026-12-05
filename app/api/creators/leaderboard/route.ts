import { allocateEstimatedOwed } from "@/lib/campaign";
import { apiJson, database } from "@/lib/server";

/**
 * Potential amount owed from verified campaign views in the last 30 days,
 * and the biggest breakouts this week (signed-up creators only).
 */
export async function GET() {
  const db = database(), since30 = Date.now() - 30 * 86_400_000, since7 = Date.now() - 7 * 86_400_000;
  const campaigns = await db.prepare("SELECT id, rate_pence AS ratePence, budget_pence AS budgetPence FROM campaigns WHERE created_at > ?").bind(since30).all<{ id: string; ratePence: number; budgetPence: number }>();
  const estimatedOwed = new Map<string, number>();
  for (const campaign of campaigns.results || []) {
    const entries = await db.prepare("SELECT id, handle, views, views_source AS viewsSource, created_at AS createdAt FROM campaign_entries WHERE campaign_id = ?").bind(campaign.id).all<{ id: string; handle: string; views: number | null; viewsSource: string; createdAt: number }>();
    const allocated = allocateEstimatedOwed(entries.results || [], campaign.ratePence, campaign.budgetPence);
    for (const entry of entries.results || []) estimatedOwed.set(entry.handle, (estimatedOwed.get(entry.handle) || 0) + (allocated.get(entry.id) || 0));
  }
  const topEstimatedOwed = [...estimatedOwed].filter(([, pence]) => pence > 0).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([handle, estimatedOwedPence]) => ({ handle, estimatedOwedPence }));
  const breakouts = await db.prepare("SELECT handle, MAX(CAST(best_views AS REAL) / usual_views) AS score, MAX(best_views) AS bestViews FROM proof_cards WHERE account_id IS NOT NULL AND source IN ('instagram_public', 'tiktok_public', 'youtube_public') AND usual_views > 0 AND created_at > ? GROUP BY handle ORDER BY score DESC LIMIT 10")
    .bind(since7).all<{ handle: string; score: number; bestViews: number }>();
  return apiJson({ topEstimatedOwed, topBreakouts: (breakouts.results || []).map((row) => ({ handle: row.handle, score: Math.round(row.score * 10) / 10, bestViews: row.bestViews })) });
}
