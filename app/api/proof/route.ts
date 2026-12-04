import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { fetchReels } from "@/lib/apify-scan";
import { buildProof, parseCount } from "@/lib/proof";
import { median } from "@/lib/trend-score";
import { recentPublicProof, saveProof } from "@/lib/proof-data";
import { captionHook, cleanHandle } from "@/lib/reel-trends";
import { apiJson, database, sameOrigin } from "@/lib/server";

const dailyScanCap = 150;

/** Make a proof card from public reels (when APIFY_TOKEN is set) or from view counts the creator types. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const body = await request.json().catch(() => null) as { handle?: unknown; views?: unknown; bestUrl?: unknown; bestHook?: unknown } | null;
  const handle = typeof body?.handle === "string" ? cleanHandle(body.handle) : null;
  if (!handle) return apiJson({ error: "Type your Instagram username, like @yourname." }, 400);
  const account = await getAccount(request).catch(() => null);

  const typed = Array.isArray(body?.views) ? body.views.slice(0, 12).map((value) => typeof value === "number" ? value : typeof value === "string" ? parseCount(value) : NaN).filter((value) => Number.isFinite(value) && value >= 0) : [];
  if (typed.length) {
    const proof = buildProof(typed);
    if (!proof) return apiJson({ error: "Add the views from at least 3 of your recent posts." }, 400);
    const bestUrl = typeof body?.bestUrl === "string" && /^https:\/\/(www\.)?instagram\.com\//.test(body.bestUrl.trim()) ? body.bestUrl.trim().slice(0, 250) : "";
    const bestHook = typeof body?.bestHook === "string" ? body.bestHook.trim().slice(0, 120) : "";
    return apiJson(await saveProof({ ...proof, handle, source: "self_reported", bestUrl, bestHook, engagementPerThousand: null }, account?.id || null), 201);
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
