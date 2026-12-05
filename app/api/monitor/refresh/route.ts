import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { scanCreators } from "@/lib/apify-scan";
import { discoverLocalBusinesses } from "@/lib/monitor-business";
import { readMonitorSettings } from "@/lib/monitor-data";
import { scanYoutubeWatchlist } from "@/lib/monitor-youtube";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { saveTrendItems, trendsForNiche } from "@/lib/trend-scan";
import { scoreTrends, sourceLabel, type TrendItem } from "@/lib/trend-score";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to check monitoring." }, 401);
  const settings = await readMonitorSettings(account.id);
  if (!settings?.enabled) return apiJson({ error: "Turn on monitoring first." }, 409);
  const now = Date.now(), db = database();
  const claim = await db.prepare("UPDATE monitor_settings SET last_checked_at = ?, updated_at = ? WHERE account_id = ? AND enabled = 1 AND (last_checked_at IS NULL OR last_checked_at < ?)")
    .bind(now, now, account.id, now - 15 * 60_000).run();
  if (!claim.meta.changes) return apiJson({ error: "You can check again in 15 minutes." }, 429);

  const tasks: Promise<unknown>[] = [trendsForNiche(settings.niche, 20)];
  const labels = ["niche"];
  if (env.YOUTUBE_API_KEY?.trim() && settings.youtubeChannels.length) {
    labels.push("youtube_watchlist"); tasks.push(scanYoutubeWatchlist(settings.niche, settings.youtubeChannels));
  }
  if (env.APIFY_TOKEN?.trim() && settings.instagramHandles.length) {
    labels.push("instagram_watchlist"); tasks.push(scanCreators(settings.niche, settings.instagramHandles));
  }
  if (env.ANTHROPIC_API_KEY?.trim()) {
    labels.push("business_research"); tasks.push(discoverLocalBusinesses(settings.niche, settings.area));
  }
  const settled = await Promise.allSettled(tasks);
  const items: TrendItem[] = [];
  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status === "rejected") { console.warn(`Monitor ${labels[i]} unavailable:`, result.reason instanceof Error ? result.reason.message : "unknown error"); continue; }
    if (labels[i] === "niche" || labels[i] === "youtube_watchlist") items.push(...result.value as TrendItem[]);
    if (labels[i] === "instagram_watchlist") items.push(...(result.value as { rows: TrendItem[] }).rows);
  }
  const watched = items.filter((item) => item.source === "youtube_api" || item.source === "instagram_public");
  if (watched.length) await saveTrendItems(watched).catch((cause) => console.warn("Monitor trend save failed:", cause instanceof Error ? cause.message : "unknown error"));
  const unique = [...new Map(scoreTrends(items).filter((item) => item.score >= 1.5).map((item) => [item.url, item])).values()].slice(0, 30);
  if (unique.length) {
    await db.batch(unique.map((item) => db.prepare(`INSERT INTO monitor_alerts
      (id, account_id, url, title, creator, platform, views, usual_views, score, posted_at, observed_at, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id, url) DO UPDATE SET title = excluded.title, views = excluded.views, usual_views = excluded.usual_views,
        score = excluded.score, posted_at = excluded.posted_at, observed_at = excluded.observed_at`)
      .bind(crypto.randomUUID(), account.id, item.url, item.format.slice(0, 120), item.creator.slice(0, 80), item.platform, item.views,
        item.creatorMedianViews, Math.round(item.score * 10), item.publishedAt ?? null, item.observedAt, sourceLabel(item.source))));
  }
  return apiJson({ checkedAt: now, found: unique.length, sourcesChecked: labels.filter((_, index) => settled[index].status === "fulfilled") });
}
