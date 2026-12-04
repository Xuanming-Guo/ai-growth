import { campaignById, publicCampaign } from "@/lib/campaign-data";
import { apiJson } from "@/lib/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const campaign = await campaignById((await context.params).id);
  return campaign ? apiJson(await publicCampaign(campaign)) : apiJson({ error: "Campaign not found." }, 404);
}
