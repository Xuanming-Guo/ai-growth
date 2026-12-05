import { campaignById, isOwner } from "@/lib/campaign-data";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** Owner swipes: right = approved (creator may post), left = passed. */
export async function POST(request: Request, context: { params: Promise<{ id: string; appId: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id, appId } = await context.params;
  const campaign = await campaignById(id);
  if (!campaign || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  if (Number(request.headers.get("content-length")) > 1_000) return apiJson({ error: "Request is too large." }, 413);
  const body = await request.json().catch(() => null) as { decision?: unknown } | null;
  const decision = body?.decision === "approved" ? "approved" : body?.decision === "passed" ? "passed" : null;
  if (!decision || !/^[0-9a-f-]{36}$/.test(appId)) return apiJson({ error: "Choose approve or pass." }, 400);
  const db = database();
  const application = await db.prepare("SELECT status, agreed_rate_pence AS agreedRatePence FROM campaign_applications WHERE id = ? AND campaign_id = ?")
    .bind(appId, id).first<{ status: string; agreedRatePence: number | null }>();
  if (!application) return apiJson({ error: "Applicant not found." }, 404);
  if (application.status === "approved" && decision === "passed") return apiJson({ error: "An agreed rate cannot be withdrawn by passing the creator. Contact them directly to amend the deal." }, 409);
  if (application.status === decision) return apiJson({ ok: true, agreedRatePence: application.agreedRatePence });
  const now = Date.now();
  const result = await db.prepare("UPDATE campaign_applications SET status = ?, decided_at = ?, agreed_rate_pence = CASE WHEN ? = 'approved' THEN ? ELSE agreed_rate_pence END WHERE id = ? AND campaign_id = ? AND status = ?")
    .bind(decision, now, decision, campaign.ratePence, appId, id, application.status).run();
  if (!result.meta.changes) return apiJson({ error: "Applicant changed elsewhere. Refresh and try again." }, 409);
  return apiJson({ ok: true, agreedRatePence: decision === "approved" ? campaign.ratePence : null });
}
