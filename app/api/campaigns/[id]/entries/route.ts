import { getAccount } from "@/lib/auth";
import { instagramShortcode } from "@/lib/campaign";
import { applicationFor, campaignById, publicCampaign } from "@/lib/campaign-data";
import { cleanHandle } from "@/lib/reel-trends";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** An approved creator submits a posted reel. Typed views remain self-reported until independently checked. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Create a free account to join." }, 401);
  const campaign = await campaignById((await context.params).id);
  if (!campaign) return apiJson({ error: "Campaign not found." }, 404);
  const application = await applicationFor(campaign.id, account.id);
  if (application?.status !== "approved") return apiJson({ error: "Wait until the business approves you, then post." }, 403);
  if ((await publicCampaign(campaign)).budgetLeftPence <= 0) return apiJson({ error: "This campaign's budget has run out." }, 409);
  const body = await request.json().catch(() => null) as { handle?: unknown; postUrl?: unknown; views?: unknown } | null;
  const suppliedHandle = typeof body?.handle === "string" ? cleanHandle(body.handle) : application.handle;
  const postUrl = typeof body?.postUrl === "string" ? body.postUrl.trim().slice(0, 250) : "";
  const code = instagramShortcode(postUrl);
  if (suppliedHandle !== application.handle) return apiJson({ error: "Use the Instagram account approved for this campaign." }, 409);
  if (!code) return apiJson({ error: "Add a valid Instagram post or reel link." }, 400);
  const views = typeof body?.views === "number" && Number.isSafeInteger(body.views) && body.views >= 0 ? body.views : null;
  const segments = new URL(postUrl).pathname.split("/").filter(Boolean);
  const kind = segments[segments.length - 2];
  const canonicalUrl = `https://www.instagram.com/${kind}/${code}/`;
  const result = await database().prepare("INSERT INTO campaign_entries (id, campaign_id, account_id, handle, post_url, views, views_source, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?) ON CONFLICT(campaign_id, post_url) DO NOTHING")
    .bind(crypto.randomUUID(), campaign.id, account.id, application.handle, canonicalUrl, views, views === null ? "pending" : "self_reported", Date.now()).run();
  if (!result.meta.changes) return apiJson({ error: "That post is already in this campaign." }, 409);
  return apiJson({ ok: true }, 201);
}
