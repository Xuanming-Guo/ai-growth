import { getAccount } from "@/lib/auth";
import { applicationFor } from "@/lib/campaign-data";
import { apiJson, database } from "@/lib/server";

/** The signed-in creator's status on this campaign: not applied, applied, approved or passed. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccount(request);
  if (!account) return apiJson({ status: null, signedIn: false });
  const campaignId = (await context.params).id;
  const application = await applicationFor(campaignId, account.id);
  const entry = await database().prepare("SELECT post_url AS postUrl, views, views_source AS viewsSource FROM campaign_entries WHERE campaign_id = ? AND account_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(campaignId, account.id).first<{ postUrl: string; views: number | null; viewsSource: string }>();
  return apiJson({ status: application?.status || null, handle: application?.handle || null, entry: entry || null, signedIn: true });
}
