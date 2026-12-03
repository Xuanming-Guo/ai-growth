import { getAccount } from "@/lib/auth";
import { apiJson } from "@/lib/server";
import { ownedPlan, planDetail } from "@/lib/strategy-data";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to see this strategy." }, 401);
  const row = await ownedPlan((await context.params).id, account.id);
  if (!row) return apiJson({ error: "Strategy not found." }, 404);
  return apiJson({ plan: await planDetail(row) });
}
