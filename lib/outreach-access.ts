import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { activeSubscription } from "@/lib/stripe-billing";
export { protectOutreachDraft } from "@/lib/outreach-preview";

/** A partial Stripe setup still locks paid drafts so configuration errors cannot expose them. */
export function outreachConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY?.trim() || env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim()
    || env.STRIPE_WEBHOOK_SECRET?.trim() || env.STRIPE_PORTAL_LOGIN_URL?.trim());
}

export async function outreachAccess(request: Request, db: D1Database): Promise<{
  configured: boolean; fullDraftAccess: boolean;
}> {
  const configured = outreachConfigured();
  if (!configured) return { configured: false, fullDraftAccess: true };
  const account = await getAccount(request);
  return { configured: true, fullDraftAccess: Boolean(account && await activeSubscription(db, account.id)) };
}

