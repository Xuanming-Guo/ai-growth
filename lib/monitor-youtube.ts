import { env } from "cloudflare:workers";
import { median, trendScore, type TrendItem } from "./trend-score.ts";

type Channel = { id: string; snippet?: { title?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
type PlaylistVideo = { contentDetails?: { videoId?: string; videoPublishedAt?: string } };
type Video = { id: string; snippet?: { title?: string; publishedAt?: string }; statistics?: { viewCount?: string }; contentDetails?: { duration?: string } };

async function youtube(path: string, params: Record<string, string>): Promise<{ items?: unknown[] }> {
  const key = env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new Error("YouTube source is not connected.");
  const query = new URLSearchParams({ ...params, key });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`YouTube returned HTTP ${response.status}.`);
  return response.json() as Promise<{ items?: unknown[] }>;
}

const views = (video: Video) => {
  const value = Number(video.statistics?.viewCount);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};
const shortVideo = (video: Video) => {
  const duration = /^PT(?:(\d+)M)?(?:(\d+)S)?$/.exec(video.contentDetails?.duration || "");
  return Boolean(duration && (duration[1] || duration[2]) && Number(duration[1] || 0) * 60 + Number(duration[2] || 0) <= 180);
};

/** Recent uploads from selected public YouTube channels, compared with that channel's other recent uploads. */
export async function scanYoutubeWatchlist(niche: string, handles: string[]): Promise<TrendItem[]> {
  if (!env.YOUTUBE_API_KEY?.trim() || !handles.length) return [];
  const channels: Channel[] = [];
  for (const handle of handles.slice(0, 5)) {
    const response = await youtube("channels", { part: "snippet,contentDetails", ...(handle.startsWith("UC") ? { id: handle } : { forHandle: handle }) });
    const channel = (response.items || [])[0] as Channel | undefined;
    if (channel) channels.push(channel);
  }
  const results: TrendItem[] = [];
  for (const channel of channels) {
    const playlistId = channel.contentDetails?.relatedPlaylists?.uploads;
    if (!playlistId) continue;
    const playlist = await youtube("playlistItems", { part: "contentDetails", playlistId, maxResults: "12" });
    const entries = (playlist.items || []) as PlaylistVideo[];
    const ids = entries.map((item) => item.contentDetails?.videoId).filter((id): id is string => Boolean(id));
    if (ids.length < 6) continue;
    const response = await youtube("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") });
    const videos = ((response.items || []) as Video[]).filter(shortVideo);
    const allViews = videos.map(views).filter((count): count is number => count !== null);
    if (allViews.length < 5) continue;
    for (const video of videos) {
      const count = views(video);
      if (count === null) continue;
      const others = videos.filter((candidate) => candidate.id !== video.id).map(views).filter((value): value is number => value !== null);
      const usual = median(others);
      if (others.length < 4 || usual < 1 || trendScore(count, usual) < 1.5) continue;
      const postedAt = Date.parse(video.snippet?.publishedAt || entries.find((entry) => entry.contentDetails?.videoId === video.id)?.contentDetails?.videoPublishedAt || "");
      if (!Number.isFinite(postedAt) || postedAt < Date.now() - 14 * 86_400_000) continue;
      // Duration approximates short-form video; YouTube's Short classification is not exposed here.
      results.push({ niche, platform: "youtube", url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
        format: (video.snippet?.title || "Untitled video").slice(0, 120), note: "Public video title; visual format has not been reviewed.",
        creator: (channel.snippet?.title || "YouTube creator").slice(0, 80), views: count, creatorMedianViews: usual,
        source: "youtube_api", publishedAt: postedAt, observedAt: Date.now() });
    }
  }
  return results.sort((a, b) => trendScore(b.views, b.creatorMedianViews) - trendScore(a.views, a.creatorMedianViews)).slice(0, 20);
}
