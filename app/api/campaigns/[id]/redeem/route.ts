import { campaignById, isOwner } from "@/lib/campaign-data";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** Staff tap +1 each time a customer shows the campaign code at the till: proof of footfall, not just reach. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const id = (await context.params).id;
  if (!(await campaignById(id)) || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const row = await database().prepare("UPDATE campaigns SET redemptions = redemptions + 1 WHERE id = ? RETURNING redemptions").bind(id).first<{ redemptions: number }>();
  return apiJson({ redemptions: row?.redemptions || 0 });
}
