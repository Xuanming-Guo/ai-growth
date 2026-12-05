// The growth agent's thinking, kept pure so it can be tested without network or Workers bindings.
import { median, trendScore } from "./trend-score.ts";

export type Platform = "instagram" | "tiktok" | "youtube";
export const platformLabel = (platform: Platform) => (platform === "tiktok" ? "TikTok" : platform === "youtube" ? "YouTube" : "Instagram");
export type Post = { platform: Platform; url: string; caption: string; views: number; likes: number | null; comments: number | null; postedAt: number | null };
export type PlatformStats = { platform: Platform; handle: string; posts: number; usualViews: number; best: (Post & { score: number }) | null; breakouts: Array<Post & { score: number }> };
export type RepostIdea = { kind: "cross_post" | "recut"; from: Post & { score: number }; to: Platform; why: string; firstLine: string };
export type SponsorLead = { brand: string; paidPosts: number; creators: string[]; examples: string[] };

const breakoutAt = 2;

/** First line a viewer reads: the caption's opening, without hashtags and mentions. */
export function hookOf(caption: string): string {
  return (caption || "").split("\n").map((line) => line.replace(/[#@][\w.]+/g, "").trim()).find((line) => line.length > 2)?.slice(0, 120) || "";
}

/** Usual views (median), best post and breakouts (2x usual or more) for one platform. Needs 3+ posts. */
export function statsFor(platform: Platform, handle: string, posts: Post[]): PlatformStats | null {
  const counted = posts.filter((post) => post.platform === platform && post.views >= 0);
  if (counted.length < 3) return null;
  const usualViews = median(counted.map((post) => post.views));
  if (usualViews < 1) return null;
  const scored = counted.map((post) => ({ ...post, score: trendScore(post.views, usualViews) })).sort((a, b) => b.score - a.score);
  return { platform, handle, posts: counted.length, usualViews, best: scored[0], breakouts: scored.filter((post) => post.score >= breakoutAt) };
}

/** Rough word-overlap test: is this hook already posted on the other platform? */
export function sameContent(a: string, b: string): boolean {
  const words = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((word) => word.length > 3));
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / Math.min(x.size, y.size) >= 0.6;
}

/**
 * Lowest-effort first posts, from content the creator already made:
 * 1. a breakout on one platform that never went up on the other (repost it);
 * 2. an old breakout (30+ days) worth re-cutting with a new first line.
 */
export function repostQueue(stats: PlatformStats[], all: Post[], now = Date.now()): RepostIdea[] {
  const ideas: RepostIdea[] = [];
  const platforms = stats.map((item) => item.platform);
  for (const item of stats) {
    for (const post of item.breakouts) {
      for (const other of platforms.filter((platform) => platform !== item.platform)) {
        const alreadyThere = all.some((candidate) => candidate.platform === other && sameContent(hookOf(candidate.caption), hookOf(post.caption)));
        if (!alreadyThere) ideas.push({ kind: "cross_post", from: post, to: other, firstLine: hookOf(post.caption), why: `Did ${post.score}x your usual on ${platformLabel(item.platform)} and isn't on ${platformLabel(other)} yet. Same video, zero filming.` });
      }
      if (post.postedAt && post.postedAt < now - 30 * 86_400_000) ideas.push({ kind: "recut", from: post, to: item.platform, firstLine: hookOf(post.caption), why: `Did ${post.score}x your usual over a month ago. Re-cut it with a new first line; new followers haven't seen it.` });
    }
  }
  // A post already queued as a repost doesn't also need a re-cut.
  const reposted = new Set(ideas.filter((idea) => idea.kind === "cross_post").map((idea) => idea.from.url));
  return ideas.filter((idea) => idea.kind === "cross_post" || !reposted.has(idea.from.url)).sort((a, b) => (a.kind === b.kind ? b.from.score - a.from.score : a.kind === "cross_post" ? -1 : 1)).slice(0, 5);
}

/** The creator's own niche, read from the hashtags they actually use (most frequent first). */
export function nicheHashtags(posts: Post[], limit = 3): string[] {
  const counts = new Map<string, number>();
  const generic = new Set(["fyp", "foryou", "foryoupage", "viral", "reels", "reel", "explore", "explorepage", "trending", "instagood", "tiktok", "instagram", "fy", "xyzbca"]);
  for (const post of posts) for (const tag of post.caption.toLowerCase().match(/#[a-z0-9_]{3,30}/g) || []) {
    const clean = tag.slice(1);
    if (!generic.has(clean)) counts.set(clean, (counts.get(clean) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([tag]) => tag);
}

/** A post is paid when its caption discloses it (UK and platform disclosure words). */
export function isPaidPost(caption: string): boolean {
  return /(^|\s)#(ad|advert|advertisement|sponsored|paidpartnership|gifted|collab|partner)\b|paid partnership|\bad\s*[|:]/i.test(caption);
}

/** Brands that already pay creators in this niche: @mentions on disclosed paid posts by other creators. */
export function sponsorLeads(niche: Array<{ owner: string; caption: string; url: string }>, exclude: string[]): SponsorLead[] {
  const leads = new Map<string, SponsorLead>();
  const skip = new Set(exclude.map((handle) => handle.toLowerCase()));
  for (const post of niche) {
    if (!isPaidPost(post.caption) || skip.has(post.owner.toLowerCase())) continue;
    for (const mention of new Set((post.caption.match(/@([a-z0-9._]{2,30})/gi) || []).map((tag) => tag.slice(1).toLowerCase().replace(/\.$/, "")))) {
      if (skip.has(mention) || mention === post.owner.toLowerCase()) continue;
      const lead = leads.get(mention) || { brand: mention, paidPosts: 0, creators: [], examples: [] };
      lead.paidPosts += 1;
      if (!lead.creators.includes(post.owner)) lead.creators.push(post.owner);
      if (lead.examples.length < 2) lead.examples.push(post.url);
      leads.set(mention, lead);
    }
  }
  return [...leads.values()].sort((a, b) => b.creators.length - a.creators.length || b.paidPosts - a.paidPosts).slice(0, 8);
}

/** Bio links often name the creator's other accounts. Returns a YouTube handle if one is linked. */
export function youtubeFromLinks(texts: string[]): string | null {
  for (const text of texts) {
    const match = /youtube\.com\/@([a-z0-9._-]{3,30})/i.exec(text) || /(?:youtube|yt)\s*[:\-–]?\s*@([a-z0-9._-]{3,30})/i.exec(text);
    if (match) return match[1].toLowerCase().replace(/\.$/, "");
  }
  return null;
}

/** Bio links often name the creator's other accounts. Returns a TikTok handle if one is linked. */
export function tiktokFromLinks(texts: string[]): string | null {
  for (const text of texts) {
    const match = /tiktok\.com\/@([a-z0-9._]{2,24})/i.exec(text) || /(?:tiktok|tt)\s*[:\-–]?\s*@([a-z0-9._]{2,24})/i.exec(text);
    if (match) return match[1].toLowerCase().replace(/\.$/, "");
  }
  return null;
}
