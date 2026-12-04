import { campaignById, isOwner } from "@/lib/campaign-data";
import { proofById } from "@/lib/proof-data";
import { apiJson, database } from "@/lib/server";

/** Owner only: creators waiting for a swipe, each with their proof card, plus running counts. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!(await campaignById(id)) || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const rows = await database().prepare("SELECT id, proof_id AS proofId, status FROM campaign_applications WHERE campaign_id = ? ORDER BY created_at LIMIT 200").bind(id).all<{ id: string; proofId: string; status: string }>();
  const all = rows.results || [];
  const waiting = await Promise.all(all.filter((row) => row.status === "applied").slice(0, 30).map(async (row) => ({ id: row.id, card: await proofById(row.proofId) })));
  return apiJson({
    waiting: waiting.filter((item) => item.card),
    approved: all.filter((row) => row.status === "approved").length,
    passed: all.filter((row) => row.status === "passed").length,
  });
}
