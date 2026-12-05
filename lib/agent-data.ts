import { env } from "cloudflare:workers";
import type { Post } from "@/lib/agent";

// Public-data scrapers on Apify. No Instagram or TikTok login is ever used and nothing is posted.
// ponytail: three fixed actors; swap via env if one breaks.
const actors = {
  instagramProfile: () => env.APIFY_IG_PROFILE_ACTOR?.trim() || "apify~instagram-profile-scraper",
  instagramReels: () => env.APIFY_REELS_ACTOR?.trim() || "scrapesmith~instagram-reels-scraper",
  tiktok: () => env.APIFY_TIKTOK_ACTOR?.trim() || "clockworks~tiktok-scraper",
  instagramHashtag: () => env.APIFY_IG_HASHTAG_ACTOR?.trim() || "apify~instagram-hashtag-scraper",
};

export const scraperReady = () => Boolean(env.APIFY_TOKEN?.trim()) || env.APIFY_MOCK === "1";
// YouTube always works: the Data API when a key is set, otherwise the channel's public RSS feed.
export const youtubeReady = () => true;

/** Keyless fallback: the channel page names its channel id, and its public feed lists the last 15 uploads with views. */
async function youtubeFeed(handle: string): Promise<Post[]> {
  const page = await fetch(`https://www.youtube.com/@${encodeURIComponent(handle)}`, { headers: { "accept-language": "en-GB,en", cookie: "SOCS=CAI; CONSENT=YES+", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36" }, signal: AbortSignal.timeout(10_000) });
  if (!page.ok) return [];
  const channel = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(await page.text())?.[1];
  if (!channel) return [];
  const feed = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`, { signal: AbortSignal.timeout(10_000) });
  if (!feed.ok) return [];
  const decode = (text: string) => text.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return (await feed.text()).split("<entry>").slice(1).flatMap((entry) => {
    const id = /<yt:videoId>([\w-]{11})</.exec(entry)?.[1];
    const views = Number(/<media:statistics views="(\d+)"/.exec(entry)?.[1]);
    if (!id || !Number.isSafeInteger(views)) return [];
    const caption = `${decode(/<media:title>([^<]*)/.exec(entry)?.[1] || "")}\n${decode(/<media:description>([^<]*)/.exec(entry)?.[1] || "")}`;
    return [{ platform: "youtube" as const, url: `https://www.youtube.com/watch?v=${id}`, caption, views, likes: num(Number(/<media:starRating count="(\d+)"/.exec(entry)?.[1])), comments: null, postedAt: time(/<published>([^<]*)/.exec(entry)?.[1]) }];
  });
}

async function youtubeApi(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY!.trim() });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`YouTube Data API returned HTTP ${response.status}.`);
  return response.json() as Promise<Record<string, unknown>>;
}

const seconds = (iso: string) => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : Infinity; };

/** A channel's last 12 uploads with public view counts (official YouTube Data API, free key, ~4 quota units). */
export async function youtubePosts(handle: string): Promise<Post[]> {
  if (env.APIFY_MOCK === "1") return mock.youtube(handle);
  if (!env.YOUTUBE_API_KEY?.trim()) return youtubeFeed(handle);
  const channel = await youtubeApi("channels", { part: "contentDetails", forHandle: `@${handle}` });
  const uploads = ((channel.items as Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>) || [])[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return [];
  const list = await youtubeApi("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "12" });
  const ids = ((list.items as Array<{ contentDetails?: { videoId?: string } }>) || []).map((item) => item.contentDetails?.videoId).filter(Boolean) as string[];
  if (!ids.length) return [];
  const videos = await youtubeApi("videos", { part: "statistics,snippet,contentDetails", id: ids.join(",") });
  return ((videos.items as Array<{ id: string; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }; snippet?: { title?: string; description?: string; publishedAt?: string }; contentDetails?: { duration?: string } }>) || []).flatMap((item) => {
    const views = Number(item.statistics?.viewCount);
    if (!Number.isSafeInteger(views)) return [];
    const short = seconds(item.contentDetails?.duration || "") <= 180;
    return [{ platform: "youtube" as const, url: short ? `https://www.youtube.com/shorts/${item.id}` : `https://www.youtube.com/watch?v=${item.id}`, caption: `${item.snippet?.title || ""}\n${item.snippet?.description || ""}`, views, likes: num(Number(item.statistics?.likeCount)), comments: num(Number(item.statistics?.commentCount)), postedAt: time(item.snippet?.publishedAt) }];
  });
}

async function run(actor: string, input: unknown): Promise<Array<Record<string, unknown>>> {
  const token = env.APIFY_TOKEN?.trim();
  if (!token) throw new Error("APIFY_TOKEN is not set.");
  const response = await fetch(`https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?timeout=180`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(190_000),
  });
  if (!response.ok) throw new Error(`Apify ${actor} returned HTTP ${response.status}.`);
  const items = await response.json() as unknown;
  return Array.isArray(items) ? items as Array<Record<string, unknown>> : [];
}

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);
const str = (value: unknown) => (typeof value === "string" ? value : "");
const time = (value: unknown) => { const parsed = typeof value === "string" ? Date.parse(value) : typeof value === "number" ? value * (value < 1e12 ? 1000 : 1) : NaN; return Number.isFinite(parsed) ? parsed : null; };

export type InstagramProfile = { handle: string; bio: string; links: string[]; followers: number | null };

export async function instagramProfile(handle: string): Promise<InstagramProfile | null> {
  if (env.APIFY_MOCK === "1") return mock.profile(handle);
  const [item] = await run(actors.instagramProfile(), { usernames: [handle] });
  if (!item) return null;
  const links = [str(item.externalUrl), ...((Array.isArray(item.externalUrls) ? item.externalUrls : []) as Array<{ url?: string }>).map((link) => str(link?.url))].filter(Boolean);
  return { handle, bio: str(item.biography), links, followers: num(item.followersCount) };
}

export async function instagramPosts(handle: string): Promise<Post[]> {
  if (env.APIFY_MOCK === "1") return mock.instagram(handle);
  const items = await run(actors.instagramReels(), { usernames: [handle], resultsLimit: 12 });
  return items.flatMap((item) => {
    const views = num(item.videoPlayCount) ?? num(item.videoViewCount);
    const url = str(item.url) || (item.shortCode ? `https://www.instagram.com/reel/${str(item.shortCode)}/` : "");
    return views === null || !url ? [] : [{ platform: "instagram" as const, url, caption: str(item.caption), views, likes: num(item.likesCount), comments: num(item.commentsCount), postedAt: time(item.timestamp) }];
  });
}

export async function tiktokPosts(handle: string): Promise<Post[]> {
  if (env.APIFY_MOCK === "1") return mock.tiktok(handle);
  const items = await run(actors.tiktok(), { profiles: [handle], resultsPerPage: 12, profileSorting: "latest", excludePinnedPosts: true, shouldDownloadVideos: false, shouldDownloadCovers: false });
  return items.flatMap((item) => {
    const views = num(item.playCount);
    const url = str(item.webVideoUrl);
    return views === null || !url ? [] : [{ platform: "tiktok" as const, url, caption: str(item.text), views, likes: num(item.diggCount), comments: num(item.commentCount), postedAt: time(item.createTimeISO) ?? time(item.createTime) }];
  });
}

/** Recent public posts in the creator's niche hashtags, used to spot which brands pay creators there. */
export async function nichePosts(hashtags: string[]): Promise<Array<{ owner: string; caption: string; url: string }>> {
  if (!hashtags.length) return [];
  if (env.APIFY_MOCK === "1") return mock.niche();
  const items = await run(actors.instagramHashtag(), { hashtags: hashtags.slice(0, 2), resultsType: "posts", resultsLimit: 30 });
  return items.map((item) => ({ owner: str(item.ownerUsername), caption: str(item.caption), url: str(item.url) })).filter((item) => item.owner && item.caption);
}

// Local test data only (APIFY_MOCK=1): lets the whole flow run without spending scraper credit.
const daysAgo = (days: number) => Date.now() - days * 86_400_000;
const mock = {
  profile: (handle: string): InstagramProfile => ({ handle, bio: `Manchester student, lifting before lectures | TT: @${handle}.lifts`, links: ["https://linktr.ee/example", `https://www.youtube.com/@${handle.replace(/\./g, "")}`], followers: 2400 }),
  youtube: (handle: string): Post[] => [400, 520, 380, 610, 4800, 450].map((views, index) => ({ platform: "youtube", url: `https://www.youtube.com/shorts/MOCK${handle.length}${index}abcd`, caption: index === 4 ? "What I eat after training on a student budget\n#gym #shorts" : `Gym short ${index} #gym`, views, likes: Math.round(views * 0.05), comments: Math.round(views * 0.003), postedAt: daysAgo(index * 4 + 2) })),
  instagram: (handle: string): Post[] => [1100, 950, 1300, 1000, 1200, 7400, 1050, 980].map((views, index) => ({ platform: "instagram", url: `https://www.instagram.com/reel/MOCK${handle.length}${index}AB/`, caption: index === 5 ? "What I eat after training on a student budget\n#gym #studentlife #mealprep" : `Training log day ${index}\n#gym #gymtok`, views, likes: Math.round(views * 0.06), comments: Math.round(views * 0.004), postedAt: daysAgo(index === 5 ? 40 : index * 3 + 1) })),
  tiktok: (handle: string): Post[] => [800, 1400, 1200, 16000, 900, 1000, 1300].map((views, index) => ({ platform: "tiktok", url: `https://www.tiktok.com/@${handle}/video/7${index}000000000000000`, caption: index === 3 ? "My 5am leg day routine nobody films\n#gym #legday" : `Quick tip ${index} #gym #fyp`, views, likes: Math.round(views * 0.08), comments: Math.round(views * 0.005), postedAt: daysAgo(index * 2 + 1) })),
  niche: () => [
    { owner: "lifts.with.amy", caption: "Leg day fuel from @myprotein #ad", url: "https://www.instagram.com/p/MOCKA1/" },
    { owner: "mcr.gym.diaries", caption: "Paid partnership with @myprotein. Code AMY10", url: "https://www.instagram.com/p/MOCKA2/" },
    { owner: "student.gains", caption: "New pre-workout @grenade_uk #gifted #ad", url: "https://www.instagram.com/p/MOCKA3/" },
    { owner: "lifts.with.amy", caption: "Training in @gymshark today", url: "https://www.instagram.com/p/MOCKA4/" },
    { owner: "deadlift.dan", caption: "@puregym open 24/7 #ad", url: "https://www.instagram.com/p/MOCKA5/" },
  ],
};
