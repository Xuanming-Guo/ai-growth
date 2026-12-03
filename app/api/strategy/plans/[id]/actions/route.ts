import { z } from "zod";
import { getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { ownedPlan } from "@/lib/strategy-data";

const inputSchema = z.object({ actionKey: z.enum(["day-1", "day-2", "day-3", "day-4", "day-5", "day-6", "day-7"]), done: z.boolean() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 200) return apiJson({ error: "Invalid action." }, 413);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to save progress." }, 401);
  const plan = await ownedPlan((await context.params).id, account.id);
  if (!plan) return apiJson({ error: "Strategy not found." }, 404);
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiJson({ error: "Invalid action." }, 400);
  if (parsed.data.done) await database().prepare("INSERT INTO strategy_actions (plan_id, action_key, completed_at) VALUES (?, ?, ?) ON CONFLICT(plan_id, action_key) DO UPDATE SET completed_at = excluded.completed_at")
    .bind(plan.id, parsed.data.actionKey, Date.now()).run();
  else await database().prepare("DELETE FROM strategy_actions WHERE plan_id = ? AND action_key = ?").bind(plan.id, parsed.data.actionKey).run();
  return apiJson({ actionKey: parsed.data.actionKey, done: parsed.data.done });
}
