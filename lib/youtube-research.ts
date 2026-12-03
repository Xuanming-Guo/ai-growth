import { env } from "cloudflare:workers";
import type { StrategyInput } from "@/lib/strategy";
import { parsePostUrl } from "@/lib/strategy";
import { database } from "@/lib/server";

export type YoutubeExample = { url: string; title: string; channel: string; publishedAt: string; views: number | null; likes: number | null };
export type YoutubeResearch = { status: "available" | "not_connected" | "quota_limited" | "unavailable"; examples: YoutubeExample[] };

function safeCount(value: unknown): number | null {
  const count = typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

async function youtubeJson(path: string, params: URLSearchParams): Promise<unknown> {
  params.set("key", env.YOUTUBE_API_KEY!.trim());
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${params}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`YouTube Data API returned HTTP ${response.status}.`);
  return response.json();
}

export async function publicYoutubeMetrics(urls: string[]): Promise<Map<string, { views: number | null; likes: number | null; comments: number | null }>> {
  const ids = urls.map((url) => parsePostUrl(url, "youtube")?.videoId).filter((id): id is string => Boolean(id));
  const result = new Map<string, { views: number | null; likes: number | null; comments: number | null }>();
  if (!env.YOUTUBE_API_KEY?.trim() || !ids.length) return result;
  const data = await youtubeJson("videos", new URLSearchParams({ part: "statistics", id: [...new Set(ids)].join(","), maxResults: "10" })) as { items?: Array<{ id?: string; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } }> };
  for (const item of data.items || []) if (item.id) result.set(item.id, { views: safeCount(item.statistics?.viewCount), likes: safeCount(item.statistics?.likeCount), comments: safeCount(item.statistics?.commentCount) });
  return result;
}

export async function youtubeMarketResearch(input: StrategyInput): Promise<YoutubeResearch> {
  if (input.platform !== "youtube" || !env.YOUTUBE_API_KEY?.trim()) return { status: "not_connected", examples: [] };
  const db = database();
  const query = `${input.topic} ${input.audience}`.trim().toLowerCase().slice(0, 140);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(query)));
  const key = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const cached = await db.prepare("SELECT results_json AS resultsJson, fetched_at AS fetchedAt FROM strategy_research_cache WHERE query_key = ?").bind(key).first<{ resultsJson: string; fetchedAt: number }>();
  if (cached && cached.fetchedAt > Date.now() - 86_400_000) return { status: "available", examples: JSON.parse(cached.resultsJson) as YoutubeExample[] };
  const dayKey = `youtube_research:${new Date().toISOString().slice(0, 10)}`;
  const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
    .bind(dayKey, Date.now()).first<{ attempts: number }>();
  if ((usage?.attempts || 0) > 20) return { status: "quota_limited", examples: [] };
  try {
    const search = await youtubeJson("search", new URLSearchParams({ part: "snippet", q: query, type: "video", order: "viewCount", maxResults: "5", publishedAfter: new Date(Date.now() - 180 * 86_400_000).toISOString() })) as { items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; publishedAt?: string } }> };
    const items = (search.items || []).filter((item) => item.id?.videoId && /^[A-Za-z0-9_-]{11}$/.test(item.id.videoId)).slice(0, 5);
    const counts = await publicYoutubeMetrics(items.map((item) => `https://www.youtube.com/watch?v=${item.id!.videoId!}`));
    const examples = items.map((item) => ({ url: `https://www.youtube.com/watch?v=${item.id!.videoId!}`, title: (item.snippet?.title || "Untitled").slice(0, 180), channel: (item.snippet?.channelTitle || "Unknown channel").slice(0, 100), publishedAt: item.snippet?.publishedAt || "", views: counts.get(item.id!.videoId!)?.views ?? null, likes: counts.get(item.id!.videoId!)?.likes ?? null }));
    await db.prepare("INSERT INTO strategy_research_cache (query_key, results_json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query_key) DO UPDATE SET results_json = excluded.results_json, fetched_at = excluded.fetched_at")
      .bind(key, JSON.stringify(examples), Date.now()).run();
    return { status: "available", examples };
  } catch (cause) {
    console.warn("YouTube research unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return { status: "unavailable", examples: [] };
  }
}
