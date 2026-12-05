import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { apiJson, database } from "@/lib/server";
import { activeSubscription, reconcileCheckout, stripeHostedUrl, stripeId, stripeMode } from "@/lib/stripe-billing";
import { subscriptionPrice } from "@/lib/stripe-price";
import { DEMO_ACCESS } from "@/lib/demo-access";

export async function GET(request: Request) {
  const account = await getAccount(request);
  if (DEMO_ACCESS) return apiJson({ signedIn: Boolean(account), demoAccess: true, configured: false, checkoutReady: false, active: false, fullDraftAccess: true });
  const secret = env.STRIPE_SECRET_KEY?.trim();
  const priceId = env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const portalRaw = env.STRIPE_PORTAL_LOGIN_URL?.trim();
  const portalLoginUrl = stripeHostedUrl(portalRaw, "billing.stripe.com");
  const configured = Boolean(secret || priceId || webhookSecret || portalRaw);
  const mode = stripeMode(secret);
  const configuredCheckout = Boolean(mode !== null && secret && priceId && stripeId.price.test(priceId) && webhookSecret && portalLoginUrl);
  const price = account && configuredCheckout && secret && priceId ? await subscriptionPrice(secret, priceId).catch(() => null) : null;
  const checkoutReady = configuredCheckout && (!account || Boolean(price));
  const db = database();
  let active = account && mode !== null && priceId ? await activeSubscription(db, account.id, mode, priceId) : false;
  if (account && !active && mode !== null && secret && priceId && price) {
    try { active = await reconcileCheckout(db, secret, priceId, account.id); }
    catch { console.warn("Stripe checkout reconciliation temporarily unavailable"); }
  }
  const row = account && mode !== null ? await db.prepare("SELECT status, cancel_at_period_end AS cancelAtPeriodEnd FROM billing_subscriptions WHERE account_id = ? AND livemode = ? ORDER BY updated_at DESC LIMIT 1")
    .bind(account.id, mode ? 1 : 0).first<{ status: string; cancelAtPeriodEnd: number }>() : null;
  return apiJson({ signedIn: Boolean(account), configured, checkoutReady, testMode: mode === false, ...(portalLoginUrl ? { portalLoginUrl } : {}), active,
    status: row?.status || null, ...(row ? { cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd) } : {}), ...(price ? { pricePence: price.amountPence, currency: price.currency, interval: price.interval } : {}) });
}
