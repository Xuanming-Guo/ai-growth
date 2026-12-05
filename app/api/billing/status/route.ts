import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { apiJson, database } from "@/lib/server";
import { stripeId } from "@/lib/stripe-billing";
import { stripeHostedUrl } from "@/lib/stripe-billing";
import { subscriptionPrice } from "@/lib/stripe-price";

export async function GET(request: Request) {
  const account = await getAccount(request);
  const secret = env.STRIPE_SECRET_KEY?.trim();
  const priceId = env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const portalRaw = env.STRIPE_PORTAL_LOGIN_URL?.trim();
  const portalLoginUrl = stripeHostedUrl(portalRaw, "billing.stripe.com");
  const configured = Boolean(secret || priceId || webhookSecret || portalRaw);
  const checkoutReady = Boolean(secret && priceId && stripeId.price.test(priceId) && webhookSecret && portalLoginUrl);
  const price = account && checkoutReady && secret && priceId ? await subscriptionPrice(secret, priceId).catch(() => null) : null;
  const row = account ? await database().prepare("SELECT status, cancel_at_period_end AS cancelAtPeriodEnd FROM billing_subscriptions WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1")
    .bind(account.id).first<{ status: string; cancelAtPeriodEnd: number }>() : null;
  return apiJson({ signedIn: Boolean(account), configured, checkoutReady, ...(portalLoginUrl ? { portalLoginUrl } : {}), active: account ? Boolean(await database().prepare("SELECT 1 FROM billing_subscriptions WHERE account_id = ? AND status IN ('active', 'trialing') LIMIT 1").bind(account.id).first()) : false,
    status: row?.status || null, ...(row ? { cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd) } : {}), ...(price ? { pricePence: price.amountPence, currency: price.currency, interval: price.interval } : {}) });
}
