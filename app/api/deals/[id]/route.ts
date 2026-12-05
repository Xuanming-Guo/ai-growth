import { allowAuthAttempt, getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { outreachAccess } from "@/lib/outreach-access";
import { dealResponse, dealSelect, readDealInput, validDealId, validPitch, validTransition, type DealRow } from "../shared";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to update your deal." }, 401);
  const { id } = await context.params;
  if (!validDealId(id)) return apiJson({ error: "Invalid deal." }, 400);
  const body = await readDealInput(request);
  if (!body || ("pitch" in body) === ("status" in body)) return apiJson({ error: "Change the pitch or the status, one at a time." }, 400);
  try {
    if (!await allowAuthAttempt(request, account.id, "deals_update")) return apiJson({ error: "Too many deal updates. Try again later." }, 429);
    const db = database();
    const access = await outreachAccess(request, db);
    const old = await db.prepare(`${dealSelect} WHERE id = ? AND account_id = ?`).bind(id, account.id).first<DealRow>();
    if (!old) return apiJson({ error: "Deal not found." }, 404);
    const now = Date.now();
    if ("pitch" in body) {
      if (!access.fullDraftAccess) return apiJson({ error: "Subscribe to edit outreach drafts." }, 402);
      const pitch = validPitch(body.pitch);
      if (!pitch || old.status !== "draft") return apiJson({ error: "You can edit the pitch while it is a draft." }, 409);
      const result = await db.prepare("UPDATE creator_deals SET pitch = ?, updated_at = ? WHERE id = ? AND account_id = ? AND status = 'draft'")
        .bind(pitch, now, id, account.id).run();
      if (!result.meta.changes) return apiJson({ error: "Deal was updated elsewhere. Reload and try again." }, 409);
    } else {
      if (!validTransition(old.status, body.status)) return apiJson({ error: "Choose the next status in the deal flow." }, 409);
      const result = await db.prepare("UPDATE creator_deals SET status = ?, updated_at = ? WHERE id = ? AND account_id = ? AND status = ?")
        .bind(body.status, now, id, account.id, old.status).run();
      if (!result.meta.changes) return apiJson({ error: "Deal was updated elsewhere. Reload and try again." }, 409);
    }
    const updated = await db.prepare(`${dealSelect} WHERE id = ? AND account_id = ?`).bind(id, account.id).first<DealRow>();
    return apiJson({ deal: dealResponse(updated!, access.fullDraftAccess) });
  } catch { return apiJson({ error: "The deal could not be updated." }, 503); }
}
