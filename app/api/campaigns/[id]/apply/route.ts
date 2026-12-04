import { getAccount } from "@/lib/auth";
import { campaignById } from "@/lib/campaign-data";
import { ownedOrClaimedProof } from "@/lib/proof-data";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** A creator applies with their proof card. The business then swipes to approve or pass. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Create a free account to apply." }, 401);
  const campaign = await campaignById((await context.params).id);
  if (!campaign) return apiJson({ error: "Campaign not found." }, 404);
  const body = await request.json().catch(() => null) as { proofId?: unknown; claimToken?: unknown } | null;
  const proof = typeof body?.proofId === "string" && /^[0-9a-f-]{36}$/.test(body.proofId) ? await ownedOrClaimedProof(body.proofId, account.id, body.claimToken) : null;
  if (!proof) return apiJson({ error: "Make a proof card you own first." }, 403);
  // Re-applying with a newer card keeps an existing decision.
  await database().prepare("INSERT INTO campaign_applications (id, campaign_id, account_id, proof_id, handle, status, created_at, decided_at) VALUES (?, ?, ?, ?, ?, 'applied', ?, NULL) ON CONFLICT(campaign_id, account_id) DO UPDATE SET proof_id = excluded.proof_id, handle = excluded.handle")
    .bind(crypto.randomUUID(), campaign.id, account.id, proof.id, proof.handle, Date.now()).run();
  return apiJson({ ok: true }, 201);
}
