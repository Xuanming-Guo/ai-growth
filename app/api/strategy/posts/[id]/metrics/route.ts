import { getAccount } from "@/lib/auth";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { resultsSchema } from "@/lib/strategy";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 500) return apiJson({ error: "Results are too large." }, 413);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to record results." }, 401);
  const id = (await context.params).id;
  if (!safeId(id)) return apiJson({ error: "Post not found." }, 404);
  const post = await database().prepare("SELECT id FROM strategy_posts WHERE id = ? AND account_id = ?")
    .bind(id, account.id).first();
  if (!post) return apiJson({ error: "Post not found." }, 404);
  const parsed = resultsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.observedAt > Date.now() + 60_000) return apiJson({ error: "Enter at least one non-negative result and a valid reading time." }, 400);
  const db = database();
  const recent = await db.prepare("SELECT COUNT(*) AS count FROM strategy_metrics WHERE post_id = ? AND account_id = ? AND observed_at > ?")
    .bind(id, account.id, Date.now() - 86_400_000).first<{ count: number }>();
  if ((recent?.count || 0) >= 20) return apiJson({ error: "Too many readings for this post today." }, 429);
  await db.prepare("INSERT INTO strategy_metrics (id, post_id, account_id, source, views, likes, comments, shares, observed_at) VALUES (?, ?, ?, 'self_reported', ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), id, account.id, parsed.data.views, parsed.data.likes, parsed.data.comments, parsed.data.shares, parsed.data.observedAt).run();
  return apiJson({ saved: true, source: "self_reported" }, 201);
}
