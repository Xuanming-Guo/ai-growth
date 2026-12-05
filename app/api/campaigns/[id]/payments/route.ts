import { campaignById, isOwner } from "@/lib/campaign-data";
import { readDealInput } from "@/app/api/deals/shared";
import { apiJson, database, sameOrigin } from "@/lib/server";

type AgreementRow = { applicationId: string; handle: string; agreedRatePence: number; approvedAt: number | null };
type PaymentRow = { id: string; applicationId: string; amountPence: number; reference: string | null; recordedAt: number; source: "business_reported" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The private business report keeps actual payment declarations apart from estimated view-based amounts. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  const campaign = await campaignById(id);
  if (!campaign || !await isOwner(request, id)) return apiJson({ error: "Use the private report link you were given." }, 404);
  const db = database();
  const applications = await db.prepare("SELECT id AS applicationId, handle, COALESCE(agreed_rate_pence, ?) AS agreedRatePence, decided_at AS approvedAt FROM campaign_applications WHERE campaign_id = ? AND status = 'approved' ORDER BY decided_at DESC LIMIT 200")
    .bind(campaign.ratePence, id).all<AgreementRow>();
  const payments = await db.prepare("SELECT id, application_id AS applicationId, amount_pence AS amountPence, reference, recorded_at AS recordedAt, source FROM campaign_payments WHERE campaign_id = ? ORDER BY recorded_at DESC LIMIT 1000")
    .bind(id).all<PaymentRow>();
  const byApplication = new Map<string, PaymentRow[]>();
  for (const payment of payments.results || []) byApplication.set(payment.applicationId, [...(byApplication.get(payment.applicationId) || []), payment]);
  return apiJson({ agreements: (applications.results || []).map((row) => {
    const recorded = byApplication.get(row.applicationId) || [];
    return { ...row, paidPence: recorded.reduce((sum, payment) => sum + payment.amountPence, 0), payments: recorded };
  }), paymentSource: "business_reported" });
}

/** Owner records a direct payment they already made. This is never a Stripe charge or a verified transfer. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const id = (await context.params).id;
  if (!await campaignById(id) || !await isOwner(request, id)) return apiJson({ error: "Use the private report link you were given." }, 404);
  const body = await readDealInput(request);
  if (!body || !uuid.test(String(body.applicationId || "")) || !uuid.test(String(body.requestId || "")) || body.confirmPaid !== true ||
    !Number.isSafeInteger(body.amountPence) || Number(body.amountPence) < 1 || Number(body.amountPence) > 1_000_000 ||
    (body.reference != null && (typeof body.reference !== "string" || body.reference.trim().length > 120 || /[\u0000-\u001f]/.test(body.reference)))) {
    return apiJson({ error: "Choose an approved creator and enter the amount actually paid in pence." }, 400);
  }
  const applicationId = String(body.applicationId), requestId = String(body.requestId);
  const amountPence = Number(body.amountPence), reference = typeof body.reference === "string" ? body.reference.trim() || null : null;
  const db = database();
  const application = await db.prepare("SELECT id FROM campaign_applications WHERE id = ? AND campaign_id = ? AND status = 'approved'")
    .bind(applicationId, id).first<{ id: string }>();
  if (!application) return apiJson({ error: "This creator has not agreed to the campaign." }, 409);
  const existing = await db.prepare("SELECT id, application_id AS applicationId, amount_pence AS amountPence, reference, recorded_at AS recordedAt, source FROM campaign_payments WHERE campaign_id = ? AND request_id = ?")
    .bind(id, requestId).first<PaymentRow>();
  if (existing) return apiJson({ payment: existing });
  const recent = await db.prepare("SELECT COUNT(*) AS count FROM campaign_payments WHERE campaign_id = ? AND recorded_at > ?")
    .bind(id, Date.now() - 86_400_000).first<{ count: number }>();
  if ((recent?.count || 0) >= 50) return apiJson({ error: "This campaign has reached its daily payment-record limit." }, 429);
  const paymentId = crypto.randomUUID(), recordedAt = Date.now();
  const result = await db.prepare("INSERT INTO campaign_payments (id, campaign_id, application_id, request_id, amount_pence, reference, source, recorded_at) VALUES (?, ?, ?, ?, ?, ?, 'business_reported', ?) ON CONFLICT(campaign_id, request_id) DO NOTHING")
    .bind(paymentId, id, applicationId, requestId, amountPence, reference, recordedAt).run();
  const payment = result.meta.changes
    ? { id: paymentId, applicationId, amountPence, reference, recordedAt, source: "business_reported" as const }
    : await db.prepare("SELECT id, application_id AS applicationId, amount_pence AS amountPence, reference, recorded_at AS recordedAt, source FROM campaign_payments WHERE campaign_id = ? AND request_id = ?")
      .bind(id, requestId).first<PaymentRow>();
  return apiJson({ payment }, result.meta.changes ? 201 : 200);
}
