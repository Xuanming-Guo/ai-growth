import { campaignById, isOwner } from "@/lib/campaign-data";
import { creatorPool } from "@/lib/proof-data";
import { apiJson, database } from "@/lib/server";

/** Owner only: signed-up creators to browse and shortlist, minus anyone who already applied to this campaign. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!(await campaignById(id)) || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const applied = await database().prepare("SELECT p.handle AS handle FROM campaign_applications a JOIN proof_cards p ON p.id = a.proof_id WHERE a.campaign_id = ?").bind(id).all<{ handle: string }>();
  const creators = await creatorPool(new Set((applied.results || []).map((row) => row.handle)));
  return apiJson({ creators: creators.map((card) => ({ id: card.id, card })) });
}
