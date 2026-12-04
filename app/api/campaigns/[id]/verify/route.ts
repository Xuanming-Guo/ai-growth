import { env } from "cloudflare:workers";
import { fetchReels } from "@/lib/apify-scan";
import { instagramShortcode } from "@/lib/campaign";
import { campaignById, entriesFor, isOwner } from "@/lib/campaign-data";
import { cleanHandle } from "@/lib/reel-trends";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** Business asks Sendwise to read each entry's public view count. Needs APIFY_TOKEN; one call covers every creator. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const id = (await context.params).id;
  if (!(await campaignById(id)) || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  if (!env.APIFY_TOKEN?.trim()) return apiJson({ error: "Automatic view checks aren't switched on yet. Views shown are what creators entered." }, 503);
  const entries = await entriesFor(id);
  const handles = [...new Set(entries.map((entry) => entry.handle))].slice(0, 25);
  if (!handles.length) return apiJson({ verified: 0 });
  try {
    // One owner cannot repeatedly trigger paid scans of the same campaign.
    const usage = await database().prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
      .bind(`campaign_verify:${id}`, Date.now(), Date.now() - 86_400_000, Date.now() - 86_400_000).first<{ attempts: number }>();
    if ((usage?.attempts || 0) > 6) return apiJson({ error: "This campaign has reached its daily view-check limit. Try again tomorrow." }, 429);
    const globalUsage = await database().prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
      .bind("campaign_verify:global", Date.now(), Date.now() - 86_400_000, Date.now() - 86_400_000).first<{ attempts: number }>();
    if ((globalUsage?.attempts || 0) > 40) return apiJson({ error: "Today's public view-check capacity has been reached. Try again tomorrow." }, 429);
    const reels = await fetchReels(handles);
    const viewsByCode = new Map<string, number>();
    for (const reel of reels) {
      const owner = reel.ownerUsername ? cleanHandle(reel.ownerUsername) : null;
      const code = reel.shortCode || instagramShortcode(reel.url || "");
      const views = reel.videoPlayCount ?? reel.videoViewCount;
      if (owner && code && typeof views === "number" && Number.isSafeInteger(views) && views >= 0) viewsByCode.set(`${owner}:${code}`, views);
    }
    const now = Date.now(), db = database();
    const updates = entries.flatMap((entry) => {
      const views = viewsByCode.get(`${entry.handle}:${instagramShortcode(entry.postUrl) || ""}`);
      return views === undefined ? [] : [db.prepare("UPDATE campaign_entries SET views = ?, views_source = 'instagram_public', checked_at = ? WHERE id = ?").bind(views, now, entry.id)];
    });
    if (updates.length) await db.batch(updates);
    return apiJson({ verified: updates.length, of: entries.length });
  } catch (cause) {
    console.warn("Campaign verify failed:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ error: "Couldn't read Instagram right now. Try again in a minute." }, 502);
  }
}
