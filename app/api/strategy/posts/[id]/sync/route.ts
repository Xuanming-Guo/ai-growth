import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { publicYoutubeMetrics } from "@/lib/youtube-research";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to update results." }, 401);
  if (!env.YOUTUBE_API_KEY?.trim()) return apiJson({ error: "YouTube public counts are not connected yet." }, 503);
  const id = (await context.params).id;
  if (!safeId(id)) return apiJson({ error: "Post not found." }, 404);
  const db = database();
  const post = await db.prepare("SELECT url, platform FROM strategy_posts WHERE id = ? AND account_id = ?")
    .bind(id, account.id).first<{ url: string; platform: string }>();
  if (!post) return apiJson({ error: "Post not found." }, 404);
  if (post.platform !== "youtube") return apiJson({ error: "Instagram results need a connected professional account; enter them manually for now." }, 400);
  const previous = await db.prepare("SELECT observed_at AS observedAt FROM strategy_metrics WHERE post_id = ? AND account_id = ? AND source = 'youtube_public' ORDER BY observed_at DESC LIMIT 1")
    .bind(id, account.id).first<{ observedAt: number }>();
  if (previous && previous.observedAt > Date.now() - 3_600_000) return apiJson({ error: "Public counts were updated recently. Try again in an hour." }, 429);
  try {
    const data = [...(await publicYoutubeMetrics([post.url])).values()][0];
    if (!data || [data.views, data.likes, data.comments].every((count) => count === null)) return apiJson({ error: "No public counts are available for this video." }, 404);
    await db.prepare("INSERT INTO strategy_metrics (id, post_id, account_id, source, views, likes, comments, shares, observed_at) VALUES (?, ?, ?, 'youtube_public', ?, ?, ?, NULL, ?)")
      .bind(crypto.randomUUID(), id, account.id, data.views, data.likes, data.comments, Date.now()).run();
    return apiJson({ saved: true, source: "youtube_public" }, 201);
  } catch { return apiJson({ error: "YouTube counts are temporarily unavailable." }, 503); }
}
