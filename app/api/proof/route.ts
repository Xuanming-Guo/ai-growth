import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { fetchReels } from "@/lib/apify-scan";
import { buildProof, parseCount } from "@/lib/proof";
import { median } from "@/lib/trend-score";
import { recentPublicProof, saveProof } from "@/lib/proof-data";
import { captionHook, cleanHandle } from "@/lib/reel-trends";
import { tiktokAccount } from "@/lib/monitor";
import { apiJson, database, sameOrigin } from "@/lib/server";

const dailyScanCap = 150;

/** Make a proof card from the saved public snapshot, or from view counts the creator types. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const raw = await request.text();
  if (raw.length > 2_000) return apiJson({ error: "Request too large." }, 413);
  let body: { platform?: unknown; handle?: unknown; views?: unknown; bestUrl?: unknown; bestHook?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const platform = body?.platform === "tiktok" ? "tiktok" : "instagram";
  const handle = typeof body?.handle === "string" ? (platform === "tiktok" ? tiktokAccount(body.handle) : cleanHandle(body.handle)) : null;
  if (!handle) return apiJson({ error: `Type a valid ${platform === "tiktok" ? "TikTok" : "Instagram"} username, like @yourname.` }, 400);
  const account = await getAccount(request).catch(() => null);

  const typed = Array.isArray(body?.views) ? body.views.slice(0, 12).map((value) => typeof value === "number" ? value : typeof value === "string" ? parseCount(value) : NaN).filter((value) => Number.isFinite(value) && value >= 0) : [];
  if (typed.length) {
    const proof = buildProof(typed);
    if (!proof) return apiJson({ error: "Add the views from at least 3 of your recent posts." }, 400);
    const bestUrl = typeof body?.bestUrl === "string" && (platform === "tiktok" ? /^https:\/\/(www\.)?tiktok\.com\/@[a-zA-Z0-9._]+\/video\/\d+\/?$/.test(body.bestUrl.trim()) : /^https:\/\/(www\.)?instagram\.com\//.test(body.bestUrl.trim())) ? body.bestUrl.trim().slice(0, 250) : "";
    const bestHook = typeof body?.bestHook === "string" ? body.bestHook.trim().slice(0, 120) : "";
    return apiJson(await saveProof({ ...proof, handle, source: platform === "tiktok" ? "tiktok_self_reported" : "self_reported", bestUrl, bestHook, engagementPerThousand: null }, account?.id || null), 201);
  }

  if (platform === "tiktok") {
    const db = database();
    const scan = await db.prepare("SELECT status FROM public_tiktok_scans WHERE handle = ?").bind(handle).first<{ status: string }>();
    if (scan?.status !== "ready") return apiJson({ pendingScan: true, error: "Your TikTok scan is still running. Return to your account scan and try the proof card when it is ready." }, 409);
    const rows = await db.prepare("SELECT p.video_id AS videoId, p.caption, p.views, p.analysis_status AS analysisStatus, p.analysis_json AS analysisJson FROM public_tiktok_posts p JOIN public_tiktok_scans s ON s.handle = p.handle WHERE p.handle = ? AND p.observed_at = s.requested_at AND s.status = 'ready' ORDER BY p.posted_at DESC LIMIT 500")
      .bind(handle).all<{ videoId: string; caption: string; views: number | null; analysisStatus: string; analysisJson: string | null }>();
    const posts = (rows.results || []).filter((row): row is typeof row & { views: number } => Number.isSafeInteger(row.views) && row.views !== null && row.views >= 0);
    const proof = buildProof(posts.map((post) => post.views));
    if (!proof) return apiJson({ needViews: true, error: "The public scan did not return enough readable view counts. Enter three recent counts to make a clearly labelled card." }, 200);
    const best = posts.reduce((top, post) => post.views > top.views ? post : top);
    let bestHook = captionHook(best.caption);
    if (best.analysisStatus === "done" && best.analysisJson) {
      try {
        const analysis: unknown = JSON.parse(best.analysisJson);
        const text = typeof analysis === "object" && analysis && "visibleText" in analysis && typeof analysis.visibleText === "string"
          ? analysis.visibleText.replace(/\s+/g, " ").trim() : "";
        if (text.length >= 3 && !/^(none|no text|not visible)$/i.test(text)) bestHook = text.slice(0, 120);
      } catch { /* Keep the caption when an older analysis is unreadable. */ }
    }
    return apiJson(await saveProof({ ...proof, handle, source: "tiktok_public", bestUrl: `https://www.tiktok.com/@${handle}/video/${best.videoId}`, bestHook, engagementPerThousand: null }, account?.id || null), 201);
  }

  if (!env.APIFY_TOKEN?.trim()) return apiJson({ needViews: true, error: "Type the views from your last few posts and we'll do the rest." }, 200);
  const cached = await recentPublicProof(handle);
  if (cached) {
    // The cached public result belongs to a previous visitor. Give this visitor
    // their own card and private claim token instead of sharing that card's ID.
    const { id: _id, createdAt: _createdAt, ...card } = cached;
    return apiJson(await saveProof(card, account?.id || null), 201);
  }
  const usage = await database().prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
    .bind(`proof_scan:${new Date().toISOString().slice(0, 10)}`, Date.now()).first<{ attempts: number }>();
  if ((usage?.attempts || 0) > dailyScanCap) return apiJson({ needViews: true, error: "We've hit today's limit for automatic checks. Type your views instead." }, 200);
  try {
    const reels = (await fetchReels([handle])).filter((reel) => reel.ownerUsername && cleanHandle(reel.ownerUsername) === handle)
      .map((reel) => ({ reel, views: reel.videoPlayCount ?? reel.videoViewCount ?? null }))
      .filter((item): item is { reel: typeof item.reel; views: number } => typeof item.views === "number" && Number.isSafeInteger(item.views) && item.views >= 0);
    const proof = buildProof(reels.map((item) => item.views));
    if (!proof) return apiJson({ needViews: true, error: "We couldn't read enough public reels for that account. Type your views instead." }, 200);
    const best = reels.reduce((top, item) => (item.views > top.views ? item : top));
    const bestUrl = best.reel.url || (best.reel.shortCode ? `https://www.instagram.com/reel/${best.reel.shortCode}/` : "");
    // Real human interaction: median likes + comments per 1,000 views across the reels read.
    const engagement = reels.filter((item) => item.views > 0 && (item.reel.likesCount != null || item.reel.commentsCount != null)).map((item) => ((item.reel.likesCount || 0) + (item.reel.commentsCount || 0)) / item.views * 1000);
    const engagementPerThousand = engagement.length >= 3 ? Math.round(median(engagement)) : null;
    return apiJson(await saveProof({ ...proof, handle, source: "instagram_public", bestUrl, bestHook: captionHook(best.reel.caption), engagementPerThousand }, account?.id || null), 201);
  } catch (cause) {
    console.warn("Proof scan failed:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ needViews: true, error: "We couldn't reach Instagram data right now. Type your views instead." }, 200);
  }
}
