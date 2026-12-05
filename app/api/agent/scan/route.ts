import { getAccount } from "@/lib/auth";
import { nicheHashtags, repostQueue, sponsorLeads, statsFor, tiktokFromLinks, youtubeFromLinks, type PlatformStats, type Post } from "@/lib/agent";
import { instagramPosts, instagramProfile, nichePosts, scraperReady, tiktokPosts, youtubePosts, youtubeReady } from "@/lib/agent-data";
import { buildProof } from "@/lib/proof";
import { saveProof } from "@/lib/proof-data";
import { cleanHandle } from "@/lib/reel-trends";
import { median } from "@/lib/trend-score";
import { apiJson, database, sameOrigin } from "@/lib/server";

// ponytail: global daily cap protects the free scraper credit (~$0.22 per full scan); raise when credit is topped up.
const dailyScanCap = 20;

/**
 * The growth agent: from one handle it finds the creator's Instagram and TikTok, reads their recent public posts,
 * finds what already worked, what to repost with zero filming, and which brands pay creators in their niche.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 2_000) return apiJson({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 2_000) return apiJson({ error: "Request too large." }, 413);
  let body: { handle?: unknown; tiktok?: unknown; youtube?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = typeof body?.handle === "string" ? cleanHandle(body.handle) : null;
  if (!handle) return apiJson({ error: "Type your Instagram username, like @yourname." }, 400);
  const account = await getAccount(request).catch(() => null);
  const db = database();

  const youtubeRaw = typeof body?.youtube === "string" ? body.youtube.trim().replace(/^https?:\/\/(www\.|m\.)?youtube\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0].toLowerCase() : "";
  const youtube = /^[a-z0-9._-]{3,30}$/.test(youtubeRaw) ? youtubeRaw : null;
  const key = youtube ? `${handle}+yt:${youtube}` : handle;
  const cached = await db.prepare("SELECT result_json AS resultJson FROM agent_scans WHERE handle = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1").bind(key, Date.now() - 86_400_000).first<{ resultJson: string }>();
  let result = cached ? JSON.parse(cached.resultJson) as AgentResult : null;
  if (!result && scraperReady()) {
    // Only paid scraper scans count towards the cap; the keyless YouTube read is free.
    const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(`agent_scan:${new Date().toISOString().slice(0, 10)}`, Date.now()).first<{ attempts: number }>();
    if ((usage?.attempts || 0) > dailyScanCap) return apiJson({ needViews: true, error: "Today's automatic scans are used up. Type your last few view counts instead." });
  }
  if (!result) {
    try { result = await scan(handle, typeof body?.tiktok === "string" ? body.tiktok : "", youtube); }
    catch (cause) {
      console.warn("Agent scan failed:", cause instanceof Error ? cause.message : "unknown error");
      return apiJson({ needViews: true, error: "We couldn't reach Instagram or TikTok right now. Type your last few view counts instead." });
    }
    if (!result.platforms.length) return apiJson({ needViews: true, error: scraperReady() ? "We couldn't read enough public posts for that account. Is it public? You can type your views instead." : "We couldn't find a public YouTube with that name yet. Add your YouTube handle, or type your last few views." });
    await db.prepare("INSERT INTO agent_scans (id, handle, result_json, proof_id, created_at) VALUES (?, ?, ?, NULL, ?)").bind(crypto.randomUUID(), key, JSON.stringify(result), Date.now()).run();
  }

  // Each visitor gets their own proof card (and private claim token) built from the scan, for pitching and campaigns.
  const lead = result.platforms[0];
  const proof = buildProof(result.views[lead.platform]);
  const card = proof && await saveProof({ ...proof, handle, source: `${lead.platform}_public`, bestUrl: lead.best?.url || "", bestHook: lead.best ? lead.bestHook : "", engagementPerThousand: result.engagementPerThousand }, account?.id || null);
  return apiJson({ result, proof: card });
}

type AgentResult = {
  handle: string; youtubeHandle: string | null; tiktokHandle: string | null; tiktokFoundBy: "given" | "bio" | "same_handle" | null; followers: number | null;
  platforms: Array<PlatformStats & { bestHook: string }>; views: Record<string, number[]>; engagementPerThousand: number | null;
  repost: ReturnType<typeof repostQueue>; niche: string[]; sponsors: ReturnType<typeof sponsorLeads>; scannedAt: number;
};

async function scan(handle: string, givenTiktok: string, givenYoutube: string | null): Promise<AgentResult> {
  // Instagram and TikTok need the paid scraper; without it the agent still reads YouTube.
  const paid = scraperReady();
  const [profile, instagram] = paid ? await Promise.all([instagramProfile(handle).catch(() => null), instagramPosts(handle).catch(() => [] as Post[])]) : [null, [] as Post[]];
  const fromBio = profile ? tiktokFromLinks([profile.bio, ...profile.links]) : null;
  const given = cleanHandle(givenTiktok.replace(/^https?:\/\/(www\.)?tiktok\.com\/@/i, ""));
  let tiktokHandle = given || fromBio || handle;
  let tiktok = paid ? await tiktokPosts(tiktokHandle).catch(() => [] as Post[]) : [];
  const foundBy: AgentResult["tiktokFoundBy"] = tiktok.length ? (given ? "given" : fromBio ? "bio" : "same_handle") : null;
  if (!tiktok.length) tiktokHandle = "";
  const youtubeHandle = givenYoutube || (profile ? youtubeFromLinks([profile.bio, ...profile.links]) : null) || handle.replace(/\./g, "");
  const youtube = youtubeReady() ? await youtubePosts(youtubeHandle).catch(() => [] as Post[]) : [];

  const platforms = [statsFor("instagram", handle, instagram), statsFor("tiktok", tiktokHandle, tiktok), statsFor("youtube", youtubeHandle, youtube)]
    .filter((item): item is PlatformStats => item !== null)
    .map((item) => ({ ...item, bestHook: item.best ? item.best.caption.split("\n")[0].replace(/[#@][\w.]+/g, "").trim().slice(0, 120) : "" }))
    .sort((a, b) => (b.best?.score || 0) - (a.best?.score || 0));
  const all = [...instagram, ...tiktok, ...youtube];
  const niche = nicheHashtags(all);
  const sponsors = sponsorLeads(paid ? await nichePosts(niche).catch(() => []) : [], [handle, tiktokHandle].filter(Boolean));
  const engagement = all.filter((post) => post.views > 0 && (post.likes !== null || post.comments !== null)).map((post) => ((post.likes || 0) + (post.comments || 0)) / post.views * 1000);
  return {
    handle, youtubeHandle: youtube.length ? youtubeHandle : null, tiktokHandle: tiktokHandle || null, tiktokFoundBy: foundBy, followers: profile?.followers ?? null,
    platforms, views: { instagram: instagram.map((post) => post.views), tiktok: tiktok.map((post) => post.views), youtube: youtube.map((post) => post.views) },
    engagementPerThousand: engagement.length >= 3 ? Math.round(median(engagement)) : null,
    repost: repostQueue(platforms, all), niche, sponsors, scannedAt: Date.now(),
  };
}
