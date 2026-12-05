import { viewReading } from "./tiktok-watch.ts";

export type EdgeTikTokPost = { videoId: string; caption: string; views: number | null; postedAt: number | null; mediaKind: "video" | "slideshow" };
export type EdgeTikTokScan = { posts: EdgeTikTokPost[]; listingFinished: boolean };

const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const videoIdPattern = /^\d{10,24}$/;

async function boundedBody(response: Response, maxBytes: number): Promise<string> {
  if (!response.ok) throw new Error(`TikTok HTTP ${response.status}`);
  if (Number(response.headers.get("content-length") || 0) > maxBytes) throw new Error("TikTok response too large");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("TikTok response empty");
  const decoder = new TextDecoder();
  let bytes = 0, output = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) { await reader.cancel(); throw new Error("TikTok response too large"); }
    output += decoder.decode(value, { stream: true });
  }
  return output + decoder.decode();
}

export function profileSecUid(html: string): string | null {
  const script = /<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!script) return null;
  try {
    const data = JSON.parse(script[1]) as { __DEFAULT_SCOPE__?: { "webapp.user-detail"?: { userInfo?: { user?: { secUid?: unknown } } } } };
    const uid = data.__DEFAULT_SCOPE__?.["webapp.user-detail"]?.userInfo?.user?.secUid;
    return typeof uid === "string" && /^MS4wLjABAAAA[A-Za-z0-9_-]{64}$/.test(uid) ? uid : null;
  } catch { return null; }
}

export function parseTikTokList(value: unknown): { posts: EdgeTikTokPost[]; hasMore: boolean; cursor: number | null } {
  if (!value || typeof value !== "object") throw new Error("Invalid TikTok listing");
  const listing = value as { statusCode?: unknown; itemList?: unknown; hasMore?: unknown; hasMorePrevious?: unknown; cursor?: unknown };
  if (listing.statusCode !== 0 || !Array.isArray(listing.itemList)) throw new Error("TikTok listing unavailable");
  const posts: EdgeTikTokPost[] = [];
  for (const item of listing.itemList.slice(0, 15)) {
    if (!item || typeof item !== "object") continue;
    const post = item as { id?: unknown; desc?: unknown; createTime?: unknown; stats?: { playCount?: unknown }; imagePost?: unknown };
    const videoId = String(post.id ?? "");
    if (!videoIdPattern.test(videoId)) continue;
    const caption = typeof post.desc === "string" ? post.desc.slice(0, 300) : "";
    const rawViews = typeof post.stats?.playCount === "string" && /^\d+$/.test(post.stats.playCount) ? Number(post.stats.playCount) : post.stats?.playCount;
    const views = viewReading(rawViews);
    const rawTime = typeof post.createTime === "string" && /^\d+$/.test(post.createTime) ? Number(post.createTime) : post.createTime;
    const postedAt = typeof rawTime === "number" && Number.isSafeInteger(rawTime) && rawTime >= 1_500_000_000 && rawTime <= 4_102_444_800 ? rawTime * 1000 : null;
    posts.push({ videoId, caption, views, postedAt, mediaKind: post.imagePost && typeof post.imagePost === "object" ? "slideshow" : "video" });
  }
  const rawCursor = listing.cursor;
  const suppliedCursor = (typeof rawCursor === "number" || typeof rawCursor === "string") && /^\d{10,16}$/.test(String(rawCursor)) ? Number(rawCursor) : null;
  const oldestPostTime = posts.map((post) => post.postedAt).filter((time): time is number => time !== null).sort((a, b) => a - b)[0];
  const cursor = suppliedCursor ?? (oldestPostTime ? oldestPostTime - 1 : null);
  const flags = [listing.hasMore, listing.hasMorePrevious];
  const hasMore = flags.some((flag) => flag === true || flag === 1) || !flags.some((flag) => flag === false || flag === 0);
  return { posts, hasMore, cursor };
}

/** A bounded public listing; complete only when TikTok explicitly reaches its end. */
export async function scanTikTokAtEdge(handle: string): Promise<EdgeTikTokScan> {
  if (!/^[a-zA-Z0-9._]{2,24}$/.test(handle)) throw new Error("Invalid TikTok handle");
  const deadline = Date.now() + 25_000;
  const profile = await fetch(`https://www.tiktok.com/@${handle}`, {
    headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml", "accept-language": "en-GB,en;q=0.9" },
    redirect: "manual", signal: AbortSignal.timeout(6_000),
  });
  const uid = profileSecUid(await boundedBody(profile, 2_000_000));
  if (!uid) throw new Error("TikTok profile listing unavailable");
  const posts = new Map<string, EdgeTikTokPost>();
  let cursor = Date.now(), listingFinished = false;
  for (let page = 0; page < 8 && Date.now() < deadline; page++) {
    const query = new URLSearchParams({
      aid: "1988", app_name: "tiktok_web", browser_language: "en-US", browser_name: "Mozilla", browser_platform: "Win32",
      count: "15", cursor: String(cursor), device_id: String(7250000000000000000 + Math.floor(Math.random() * 1_000_000_000)),
      device_platform: "web_pc", from_page: "user", secUid: uid, type: "1", verifyFp: `verify_${Math.random().toString(16).slice(2, 9)}`,
    });
    try {
      const response = await fetch(`https://www.tiktok.com/api/creator/item_list/?${query}`, {
        headers: { "user-agent": userAgent, accept: "application/json", referer: `https://www.tiktok.com/@${handle}` },
        redirect: "manual", signal: AbortSignal.timeout(Math.max(1, Math.min(6_000, deadline - Date.now()))),
      });
      if (!(response.headers.get("content-type") || "").includes("json")) throw new Error("TikTok listing is not JSON");
      const pageData = parseTikTokList(JSON.parse(await boundedBody(response, 500_000)));
      const previousCount = posts.size;
      for (const post of pageData.posts) posts.set(post.videoId, post);
      if (!pageData.hasMore) { listingFinished = true; break; }
      if (!pageData.cursor || pageData.cursor === cursor || posts.size === previousCount) break;
      cursor = pageData.cursor;
    } catch (cause) {
      if (posts.size === 0) throw cause;
      break;
    }
  }
  if (posts.size === 0 || [...posts.values()].filter((post) => post.views !== null).length < 3) throw new Error("TikTok listing has too few measured posts");
  return { posts: [...posts.values()], listingFinished };
}
