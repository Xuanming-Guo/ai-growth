import { campaignById, isOwner } from "@/lib/campaign-data";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** Owner swipes: right = approved (creator may post), left = passed. */
export async function POST(request: Request, context: { params: Promise<{ id: string; appId: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id, appId } = await context.params;
  if (!(await campaignById(id)) || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const body = await request.json().catch(() => null) as { decision?: unknown } | null;
  const decision = body?.decision === "approved" ? "approved" : body?.decision === "passed" ? "passed" : null;
  if (!decision || !/^[0-9a-f-]{36}$/.test(appId)) return apiJson({ error: "Choose approve or pass." }, 400);
  const result = await database().prepare("UPDATE campaign_applications SET status = ?, decided_at = ? WHERE id = ? AND campaign_id = ?").bind(decision, Date.now(), appId, id).run();
  return result.meta.changes ? apiJson({ ok: true }) : apiJson({ error: "Applicant not found." }, 404);
}
