import { env } from "cloudflare:workers";
import { apiJson, database } from "@/lib/server";
import { median, nicheMatches, normalizeNiche, scoreTrends, type ScoredTrend, type TrendItem } from "@/lib/trend-score";

const freshFor = 14 * 86_400_000;
const youtubeRefreshAfter = 86_400_000;

type Row = { niche: string; platform: TrendItem["platform"]; url: string; format: string; note: string; creator: string; views: number; creatorMedianViews: number; source: TrendItem["source"]; publishedAt: number | null; observedAt: number };
const columns = "niche, platform, url, format, note, creator, views, creator_median_views AS creatorMedianViews, source, published_at AS publishedAt, observed_at AS observedAt";

export async function saveTrendItems(items: TrendItem[]): Promise<void> {
  if (!items.length) return;
  const db = database();
  await db.batch(items.map((item) => db.prepare(`INSERT INTO trend_items (id, niche, platform, url, format, note, creator, views, creator_median_views, source, published_at, observed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(niche, url) DO UPDATE SET format = excluded.format, note = excluded.note, creator = excluded.creator, views = excluded.views,
      creator_median_views = excluded.creator_median_views, source = excluded.source, published_at = excluded.published_at, observed_at = excluded.observed_at`)
    .bind(crypto.randomUUID(), normalizeNiche(item.niche), item.platform, item.url, item.format.slice(0, 120), item.note.slice(0, 160), item.creator.slice(0, 80), item.views, item.creatorMedianViews, item.source, item.publishedAt ?? null, item.observedAt)));
}

export async function scannedNiches(): Promise<string[]> {
  const rows = await database().prepare("SELECT niche, MAX(observed_at) AS latest FROM trend_items WHERE observed_at > ? GROUP BY niche ORDER BY latest DESC LIMIT 20")
    .bind(Date.now() - freshFor).all<{ niche: string }>();
  return (rows.results || []).map((row) => row.niche);
}

/** Fresh scored posts for one niche, best first. Runs a YouTube Shorts scan first when a key is set and the niche is stale. */
export async function trendsForNiche(rawNiche: string, limit = 12): Promise<ScoredTrend[]> {
  const niche = normalizeNiche(rawNiche);
  if (!niche) return [];
  const db = database();
  const latestYoutube = await db.prepare("SELECT MAX(observed_at) AS latest FROM trend_items WHERE niche = ? AND source = 'youtube_api'").bind(niche).first<{ latest: number | null }>();
  if (env.YOUTUBE_API_KEY?.trim() && (latestYoutube?.latest || 0) < Date.now() - youtubeRefreshAfter) {
    await saveTrendItems(await youtubeShortsScan(niche)).catch((cause) => console.warn("Trend scan unavailable:", cause instanceof Error ? cause.message : "unknown error"));
  }
  const rows = await db.prepare(`SELECT ${columns} FROM trend_items WHERE niche = ? AND observed_at > ? LIMIT 60`).bind(niche, Date.now() - freshFor).all<Row>();
  return scoreTrends(rows.results || []).slice(0, limit);
}

/** Best match between a creator's free-text topic and the niches the team or YouTube has scanned. */
export async function trendsForTopic(topic: string, limit = 8): Promise<{ niche: string; items: ScoredTrend[] }> {
  const niche = (await scannedNiches()).find((candidate) => nicheMatches(candidate, topic)) || normalizeNiche(topic);
  return { niche, items: await trendsForNiche(niche, limit) };
}

async function youtube(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY!.trim() });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`YouTube Data API returned HTTP ${response.status}.`);
  return response.json() as Promise<Record<string, unknown>>;
}

const views = (value: unknown) => { const n = Number((value as { statistics?: { viewCount?: string } })?.statistics?.viewCount); return Number.isSafeInteger(n) && n >= 0 ? n : null; };

/**
 * Real scan: last week's most-viewed Shorts for the niche, each scored against its channel's
 * median views over its last 10 uploads. Quota per scan is roughly 100 (search) + 3 per channel.
 */
// ponytail: day-capped by the shared counter below; move to a scheduled job if scans need to run without a visitor.
export async function youtubeShortsScan(niche: string): Promise<TrendItem[]> {
  const db = database();
  const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
    .bind(`trend_scan:${new Date().toISOString().slice(0, 10)}`, Date.now()).first<{ attempts: number }>();
  if ((usage?.attempts || 0) > 30) return [];
  const search = await youtube("search", { part: "snippet", q: `${niche} #shorts`, type: "video", videoDuration: "short", order: "viewCount", maxResults: "12", publishedAfter: new Date(Date.now() - 7 * 86_400_000).toISOString(), relevanceLanguage: "en" });
  const hits = ((search.items as Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string } }>) || [])
    .filter((item) => item.id?.videoId && item.snippet?.channelId);
  if (!hits.length) return [];
  const stats = await youtube("videos", { part: "statistics", id: hits.map((hit) => hit.id!.videoId!).join(",") });
  const viewsById = new Map(((stats.items as Array<{ id: string }>) || []).map((item) => [item.id, views(item)]));
  const channelIds = [...new Set(hits.map((hit) => hit.snippet!.channelId!))].slice(0, 10);
  const channels = await youtube("channels", { part: "contentDetails", id: channelIds.join(",") });
  const medians = new Map<string, number>();
  for (const channel of (channels.items as Array<{ id: string; contentDetails?: { relatedPlaylists?: { uploads?: string } } }>) || []) {
    const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) continue;
    const recent = await youtube("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "10" }).catch(() => null);
    const ids = ((recent?.items as Array<{ contentDetails?: { videoId?: string } }>) || []).map((item) => item.contentDetails?.videoId).filter(Boolean) as string[];
    if (ids.length < 3) continue;
    const recentStats = await youtube("videos", { part: "statistics", id: ids.join(",") });
    const typical = median(((recentStats.items as unknown[]) || []).map(views).filter((n): n is number => n !== null));
    if (typical > 0) medians.set(channel.id, typical);
  }
  const now = Date.now();
  return hits.flatMap((hit) => {
    const id = hit.id!.videoId!, channelId = hit.snippet!.channelId!, count = viewsById.get(id), typical = medians.get(channelId);
    if (count == null || !typical) return [];
    const publishedAt = Date.parse(hit.snippet!.publishedAt || "");
    return [{ niche, platform: "youtube" as const, url: `https://www.youtube.com/shorts/${id}`, format: (hit.snippet!.title || "Untitled Short").slice(0, 120), note: "", creator: (hit.snippet!.channelTitle || "").slice(0, 80), views: count, creatorMedianViews: typical, source: "youtube_api" as const, publishedAt: Number.isFinite(publishedAt) ? publishedAt : null, observedAt: now }];
  });
}

function tokenMatches(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

/** Team-only routes: null when the request carries SCAN_ADMIN_TOKEN, otherwise the error response to return. */
export function teamAuthError(request: Request): Response | null {
  const expected = env.SCAN_ADMIN_TOKEN?.trim();
  if (!expected || expected.length < 16) return apiJson({ error: "Team scan tools are off. Set SCAN_ADMIN_TOKEN (16+ characters) first." }, 503);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() || "";
  return tokenMatches(given, expected) ? null : apiJson({ error: "Wrong team token." }, 401);
}
