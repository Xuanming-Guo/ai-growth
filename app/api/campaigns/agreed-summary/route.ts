import { apiJson, database } from "@/lib/server";

type BusinessSummary = {
  campaignId: string;
  business: string;
  area: string;
  ratePence: number;
  approvedCreators: number;
  paidCreators: number;
  paidPence: number;
};

/** Only business-created campaigns with accepted creators are listed. Payments are owner-reported, not verified by ABG. */
export async function GET() {
  const rows = await database().prepare(`
    SELECT c.id AS campaignId, c.business, c.area, c.rate_pence AS ratePence,
      (SELECT COUNT(*) FROM campaign_applications a WHERE a.campaign_id = c.id AND a.status = 'approved') AS approvedCreators,
      (SELECT COUNT(DISTINCT p.application_id) FROM campaign_payments p WHERE p.campaign_id = c.id) AS paidCreators,
      (SELECT COALESCE(SUM(p.amount_pence), 0) FROM campaign_payments p WHERE p.campaign_id = c.id) AS paidPence
    FROM campaigns c
    WHERE EXISTS (SELECT 1 FROM campaign_applications a WHERE a.campaign_id = c.id AND a.status = 'approved')
    ORDER BY c.created_at DESC LIMIT 20
  `).all<BusinessSummary>();
  return apiJson({ businesses: (rows.results || []).map((row) => ({ ...row, paymentSource: "business_reported" as const })) });
}
