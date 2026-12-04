import { allocateEarnings } from "@/lib/campaign";
import { campaignById, entriesFor, isOwner } from "@/lib/campaign-data";
import { apiJson } from "@/lib/server";

/** Private report for the business: every post, its views, what they owe each creator, and till redemptions. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  const campaign = await campaignById(id);
  if (!campaign || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const entries = await entriesFor(id);
  const owed = allocateEarnings(entries, campaign.ratePence, campaign.budgetPence);
  const rows = entries.map(({ accountId: _account, ...entry }) => ({ ...entry, owedPence: owed.get(entry.id) || 0 }));
  return apiJson({
    campaign,
    entries: rows,
    totals: { posts: rows.length, views: rows.reduce((sum, row) => sum + (row.views || 0), 0), owedPence: rows.reduce((sum, row) => sum + row.owedPence, 0), redemptions: campaign.redemptions },
  });
}
