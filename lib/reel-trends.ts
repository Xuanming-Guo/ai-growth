import { median, trendScore, type TrendItem } from "./trend-score.ts";

const recentDays = 45;

export type ApifyReel = {
  url?: string; shortCode?: string; caption?: string; timestamp?: string; inputUrl?: string;
  ownerUsername?: string; videoPlayCount?: number | null; videoViewCount?: number | null; likesCount?: number | null; commentsCount?: number | null;
};

export function cleanHandle(value: string): string | null {
  const handle = value.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0].toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

/** First line of the caption, which is the hook a viewer reads, without hashtags or mentions. */
export function captionHook(caption: string | undefined): string {
  const line = (caption || "").split("\n").map((part) => part.replace(/[#@][\w.]+/g, "").trim()).find((part) => part.length > 2) || "Untitled reel";
  return line.slice(0, 120);
}

/** Pure: turn one creator's recent reels into scored trend rows (only posts that beat that creator's usual views). */
export function reelsToTrends(niche: string, reels: ApifyReel[], now = Date.now()): TrendItem[] {
  const byOwner = new Map<string, ApifyReel[]>();
  for (const reel of reels) {
    const owner = (reel.ownerUsername || cleanHandle(reel.inputUrl || "") || "").toLowerCase();
    if (owner) byOwner.set(owner, [...(byOwner.get(owner) || []), reel]);
  }
  const rows: TrendItem[] = [];
  for (const [owner, list] of byOwner) {
    const counted = list.map((reel) => ({ reel, views: reel.videoPlayCount ?? reel.videoViewCount ?? null })).filter((item): item is { reel: ApifyReel; views: number } => typeof item.views === "number" && item.views >= 0);
    if (counted.length < 5) continue; // too few reels to know this creator's normal
    const usual = median(counted.map((item) => item.views));
    if (usual < 1) continue;
    for (const { reel, views } of counted) {
      const posted = reel.timestamp ? Date.parse(reel.timestamp) : NaN;
      if (Number.isFinite(posted) && posted < now - recentDays * 86_400_000) continue;
      if (trendScore(views, usual) < 1.5) continue;
      const url = reel.url || (reel.shortCode ? `https://www.instagram.com/reel/${reel.shortCode}/` : "");
      if (!/^https:\/\/(www\.)?instagram\.com\//.test(url)) continue;
      const engagement = [reel.likesCount != null ? `${reel.likesCount.toLocaleString("en-GB")} likes` : "", reel.commentsCount != null ? `${reel.commentsCount.toLocaleString("en-GB")} comments` : ""].filter(Boolean).join(" · ");
      rows.push({ niche, platform: "instagram", url, format: captionHook(reel.caption), note: engagement, creator: `@${owner}`, views, creatorMedianViews: usual, source: "instagram_public", publishedAt: Number.isFinite(posted) ? posted : null, observedAt: now });
    }
  }
  return rows;
}
