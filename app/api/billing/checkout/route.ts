import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { liveSubscription, stripeApi, stripeHostedUrl, stripeId } from "@/lib/stripe-billing";
import { acquireCheckoutLock, releaseCheckoutLock } from "@/lib/stripe-checkout-lock";
import { subscriptionPrice } from "@/lib/stripe-price";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in before subscribing." }, 401);
  const secret = env.STRIPE_SECRET_KEY?.trim();
  const priceId = env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
  if (!secret || !priceId || !stripeId.price.test(priceId) || !env.STRIPE_WEBHOOK_SECRET?.trim() || !stripeHostedUrl(env.STRIPE_PORTAL_LOGIN_URL?.trim(), "billing.stripe.com")) return apiJson({ error: "Subscriptions are not configured yet." }, 503);
  const db = database();
  if (await liveSubscription(db, account.id)) return apiJson({ error: "A subscription already exists. Manage it from billing." }, 409);
  const now = Date.now();
  const recent = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
    .bind(`billing_checkout:${account.id}`, now, now - 3_600_000, now - 3_600_000).first<{ attempts: number }>();
  if ((recent?.attempts || 0) > 5) return apiJson({ error: "Too many checkout attempts. Try again in an hour." }, 429);
  const price = await subscriptionPrice(secret, priceId).catch(() => null);
  if (!price) return apiJson({ error: "Configure an active monthly or yearly GBP recurring Stripe Price." }, 503);

  const lockId = await acquireCheckoutLock(db, account.id);
  if (!lockId) return apiJson({ error: "Checkout is opening in another tab. Try again shortly." }, 409);
  let release = false;
  try {
    if (await liveSubscription(db, account.id)) { release = true; return apiJson({ error: "A subscription already exists. Manage it from billing." }, 409); }
    let customer = await db.prepare("SELECT stripe_customer_id AS id FROM billing_customers WHERE account_id = ?").bind(account.id).first<{ id: string }>();
    if (!customer) {
      const created = await stripeApi(secret, "customers", new URLSearchParams({ email: account.email, "metadata[abg_account_id]": account.id }), `abg-customer-${account.id}`);
      if (typeof created.id !== "string" || !stripeId.customer.test(created.id)) throw new Error("Invalid Stripe customer");
      await db.prepare("INSERT INTO billing_customers (account_id, stripe_customer_id, created_at) VALUES (?, ?, ?) ON CONFLICT(account_id) DO NOTHING").bind(account.id, created.id, Date.now()).run();
      customer = await db.prepare("SELECT stripe_customer_id AS id FROM billing_customers WHERE account_id = ?").bind(account.id).first<{ id: string }>();
    }
    if (!customer || !stripeId.customer.test(customer.id)) throw new Error("Customer mapping missing");
    // A completed Checkout may outlive its session expiry while its webhook is
    // delayed. Stripe's current customer state prevents a second paid plan.
    const subscriptions = await stripeApi(secret, `subscriptions?customer=${encodeURIComponent(customer.id)}&status=all&limit=100`);
    if (subscriptions.has_more === true) { release = true; return apiJson({ error: "Billing history needs review before another checkout." }, 409); }
    const existingSubscriptions = Array.isArray(subscriptions.data) ? subscriptions.data : [];
    if (existingSubscriptions.some((value) => {
      if (!value || typeof value !== "object") return false;
      const subscription = value as Record<string, unknown>;
      const metadata = subscription.metadata && typeof subscription.metadata === "object" ? subscription.metadata as Record<string, unknown> : {};
      return metadata.abg_product === "creator_growth" && metadata.abg_account_id === account.id && !["canceled", "incomplete_expired"].includes(String(subscription.status));
    })) { release = true; return apiJson({ error: "A subscription or payment is being confirmed. Check billing status before trying again." }, 409); }
    const existing = await db.prepare("SELECT session_id AS sessionId, checkout_url AS url FROM billing_checkout_sessions WHERE account_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1")
      .bind(account.id, Date.now()).first<{ sessionId: string; url: string }>();
    if (existing) {
      const session = await stripeApi(secret, `checkout/sessions/${encodeURIComponent(existing.sessionId)}`);
      if (session.status === "open") { release = true; return apiJson({ url: existing.url }); }
      if (session.status === "complete") { release = true; return apiJson({ error: "Your payment is being confirmed. Refresh billing status shortly." }, 409); }
    }
    const origin = new URL(request.url).origin;
    const params = new URLSearchParams({ mode: "subscription", customer: customer.id,
      "line_items[0][price]": priceId, "line_items[0][quantity]": "1",
      client_reference_id: account.id,
      "metadata[abg_product]": "creator_growth", "metadata[abg_account_id]": account.id,
      "subscription_data[metadata][abg_product]": "creator_growth", "subscription_data[metadata][abg_account_id]": account.id,
      "subscription_data[trial_period_days]": "14",
      success_url: `${origin}/create?billing=returned`, cancel_url: `${origin}/create?billing=cancelled` });
    const session = await stripeApi(secret, "checkout/sessions", params, `abg-subscribe-${lockId}`);
    const url = stripeHostedUrl(session.url, "checkout.stripe.com");
    if (typeof session.id !== "string" || !stripeId.session.test(session.id) || !url || !Number.isSafeInteger(session.expires_at) || (session.expires_at as number) * 1000 <= Date.now()) throw new Error("Invalid Stripe Checkout Session");
    await db.prepare("INSERT INTO billing_checkout_sessions (session_id, account_id, stripe_customer_id, checkout_url, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(session_id) DO NOTHING")
      .bind(session.id, account.id, customer.id, url, (session.expires_at as number) * 1000, Date.now()).run();
    release = true;
    return apiJson({ url });
  } catch (cause) {
    console.warn("Stripe subscription checkout failed:", cause instanceof Error ? cause.name : "unknown");
    return apiJson({ error: "Could not open subscription checkout. Try again shortly." }, 502);
  } finally {
    if (release) await releaseCheckoutLock(db, account.id, lockId);
  }
}
