import { apiJson, database } from "@/lib/server";
import { publicLeaderboardReel, type LeaderboardRow } from "@/lib/public-leaderboard";

export async function GET(request: Request) {
  const latest = new URL(request.url).searchParams.get("sort") === "latest";
  const order = latest
    ? "published_at DESC, created_at DESC"
    : "CASE WHEN COALESCE(verified_views, reported_views) IS NULL THEN 1 ELSE 0 END, COALESCE(verified_views, reported_views) DESC, published_at DESC";
  const rows = await database().prepare(`SELECT id, name, title, instagram_url AS instagramUrl, thumbnail_key IS NOT NULL AS hasThumbnail, COALESCE(verified_views, reported_views) AS viewCount, metric_source AS metricSource, published_at AS publishedAt FROM projects WHERE instagram_url IS NOT NULL ORDER BY ${order} LIMIT 100`).all<LeaderboardRow>();
  return apiJson({ reels: rows.results.map(publicLeaderboardReel) });
}
