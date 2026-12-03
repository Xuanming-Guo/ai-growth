import { z } from "zod";
import { getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { parsePostUrl } from "@/lib/strategy";
import { ownedPlan } from "@/lib/strategy-data";

const inputSchema = z.object({ url: z.string().trim().min(10).max(250), briefIndex: z.number().int().min(0).max(2).nullable(), publishedAt: z.number().int().min(1_577_836_800_000).max(9_999_999_999_999) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 1000) return apiJson({ error: "Link is too long." }, 413);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to add a post." }, 401);
  const plan = await ownedPlan((await context.params).id, account.id);
  if (!plan) return apiJson({ error: "Strategy not found." }, 404);
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.publishedAt > Date.now() + 86_400_000) return apiJson({ error: "Add a valid post link and publication date." }, 400);
  const normalized = parsePostUrl(parsed.data.url, plan.platform);
  if (!normalized) return apiJson({ error: `Use a valid ${plan.platform} post link.` }, 400);
  const db = database();
  const existing = await db.prepare("SELECT id FROM strategy_posts WHERE plan_id = ? AND account_id = ? AND url = ?")
    .bind(plan.id, account.id, normalized.url).first<{ id: string }>();
  if (existing) return apiJson({ id: existing.id, duplicate: true });
  const count = await db.prepare("SELECT COUNT(*) AS count FROM strategy_posts WHERE plan_id = ? AND kind = 'published'").bind(plan.id).first<{ count: number }>();
  if ((count?.count || 0) >= 30) return apiJson({ error: "This strategy has reached its 30-post tracking limit." }, 429);
  const id = crypto.randomUUID();
  try {
    await db.prepare("INSERT INTO strategy_posts (id, plan_id, account_id, kind, url, platform, brief_index, published_at, created_at) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)")
      .bind(id, plan.id, account.id, normalized.url, plan.platform, parsed.data.briefIndex, parsed.data.publishedAt, Date.now()).run();
  } catch (cause) {
    if (!(cause instanceof Error) || !/UNIQUE constraint failed/i.test(cause.message)) throw cause;
    const winner = await db.prepare("SELECT id FROM strategy_posts WHERE plan_id = ? AND account_id = ? AND url = ?")
      .bind(plan.id, account.id, normalized.url).first<{ id: string }>();
    if (!winner) throw cause;
    return apiJson({ id: winner.id, duplicate: true });
  }
  return apiJson({ id, duplicate: false }, 201);
}
