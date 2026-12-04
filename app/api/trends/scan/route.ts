import { apiJson, sameOrigin } from "@/lib/server";
import { scanCreators } from "@/lib/apify-scan";
import { cleanHandle } from "@/lib/reel-trends";
import { normalizeNiche } from "@/lib/trend-score";
import { saveTrendItems, teamAuthError } from "@/lib/trend-scan";

/** Team-only: pull public reels for a watchlist of creators and save the ones that beat each creator's usual views. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const denied = teamAuthError(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { niche?: unknown; handles?: unknown } | null;
  const niche = typeof body?.niche === "string" ? normalizeNiche(body.niche) : "";
  const handles = [...new Set((Array.isArray(body?.handles) ? body.handles : []).map((value) => typeof value === "string" ? cleanHandle(value) : null).filter((value): value is string => Boolean(value)))];
  if (niche.length < 2 || !handles.length) return apiJson({ error: "Add a niche and at least one Instagram username." }, 400);
  if (handles.length > 25) return apiJson({ error: "Scan at most 25 creators at a time." }, 400);
  try {
    const { rows, reels } = await scanCreators(niche, handles);
    await saveTrendItems(rows);
    return apiJson({ niche, creators: handles.length, reelsRead: reels, saved: rows.length }, 201);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown error";
    return apiJson({ error: message === "APIFY_TOKEN is not set." ? "Set the APIFY_TOKEN secret to scan creators." : `Scan failed: ${message}` }, 502);
  }
}
