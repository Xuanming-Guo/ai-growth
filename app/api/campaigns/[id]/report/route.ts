import { env } from "cloudflare:workers";
import { allocateEstimatedOwed } from "@/lib/campaign";
import { campaignById, entriesFor, isOwner } from "@/lib/campaign-data";
import { apiJson } from "@/lib/server";

/** Private report: reported views, verified-view estimates conditional on the business accepting the posts, and till redemptions. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  const campaign = await campaignById(id);
  if (!campaign || !(await isOwner(request, id))) return apiJson({ error: "Use the private report link you were given." }, 404);
  const entries = await entriesFor(id);
  const estimatedOwed = allocateEstimatedOwed(entries, campaign.ratePence, campaign.budgetPence);
  const rows = entries.map((entry) => ({
    id: entry.id, handle: entry.handle, postUrl: entry.postUrl, views: entry.views,
    viewsSource: entry.viewsSource, checkedAt: entry.checkedAt, createdAt: entry.createdAt,
    owedPence: estimatedOwed.get(entry.id) || 0,
  }));
  return apiJson({
    campaign,
    entries: rows,
    viewCheckingAvailable: Boolean(env.APIFY_TOKEN?.trim()),
    totals: { posts: rows.length, views: rows.reduce((sum, row) => sum + (row.views || 0), 0), verifiedViews: rows.reduce((sum, row) => sum + (row.viewsSource === "instagram_public" ? row.views || 0 : 0), 0), owedPence: rows.reduce((sum, row) => sum + row.owedPence, 0), redemptions: campaign.redemptions },
  });
}
