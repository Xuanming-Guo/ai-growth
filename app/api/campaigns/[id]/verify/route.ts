import { env } from "cloudflare:workers";
import { fetchReels } from "@/lib/apify-scan";
import { instagramShortcode } from "@/lib/campaign";
import { campaignById, entriesFor, isOwner } from "@/lib/campaign-data";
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
    const reels = await fetchReels(handles);
    const viewsByCode = new Map<string, number>();
    for (const reel of reels) {
      const code = reel.shortCode || instagramShortcode(reel.url || "");
      const views = reel.videoPlayCount ?? reel.videoViewCount;
      if (code && typeof views === "number") viewsByCode.set(code, views);
    }
    const now = Date.now(), db = database();
    const updates = entries.flatMap((entry) => {
      const views = viewsByCode.get(instagramShortcode(entry.postUrl) || "");
      return views === undefined ? [] : [db.prepare("UPDATE campaign_entries SET views = ?, views_source = 'instagram_public', checked_at = ? WHERE id = ?").bind(views, now, entry.id)];
    });
    if (updates.length) await db.batch(updates);
    return apiJson({ verified: updates.length, of: entries.length });
  } catch (cause) {
    console.warn("Campaign verify failed:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ error: "Couldn't read Instagram right now. Try again in a minute." }, 502);
  }
}
