export const stripeId = {
  customer: /^cus_[A-Za-z0-9]+$/,
  subscription: /^sub_[A-Za-z0-9]+$/,
  session: /^cs_(?:test_|live_)[A-Za-z0-9]+$/,
  event: /^evt_[A-Za-z0-9]+$/,
  price: /^price_[A-Za-z0-9]+$/,
};

export type BillingSubscription = {
  id: string;
  customer: string;
  status: string;
  priceId: string;
  accountId: string;
  cancelAtPeriodEnd: boolean;
  livemode: boolean;
};

/** Unknown credentials never select a billing namespace. */
export function stripeMode(secret: string | undefined): boolean | null {
  const match = secret?.trim().match(/^(?:sk|rk)_(test|live)_[A-Za-z0-9]+$/);
  return match ? match[1] === "live" : null;
}

export function sessionMatchesMode(id: unknown, livemode: boolean): id is string {
  return typeof id === "string" && stripeId.session.test(id) && id.startsWith(livemode ? "cs_live_" : "cs_test_");
}

/** Only our creator plan subscriptions, associated with an existing account, grant access. */
export function parseBillingSubscription(value: unknown): BillingSubscription | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata as Record<string, unknown> : {};
  const items = item.items && typeof item.items === "object" ? item.items as Record<string, unknown> : {};
  const first = Array.isArray(items.data) ? items.data[0] as Record<string, unknown> | undefined : undefined;
  const price = first?.price && typeof first.price === "object" ? first.price as Record<string, unknown> : {};
  if (typeof item.id !== "string" || !stripeId.subscription.test(item.id)
    || typeof item.livemode !== "boolean"
    || typeof item.customer !== "string" || !stripeId.customer.test(item.customer)
    || typeof item.status !== "string" || !["active", "canceled", "incomplete", "incomplete_expired", "past_due", "paused", "trialing", "unpaid"].includes(item.status)
    || metadata.abg_product !== "creator_growth"
    || typeof metadata.abg_account_id !== "string" || !/^[0-9a-f-]{36}$/.test(metadata.abg_account_id)
    || typeof price.id !== "string" || !stripeId.price.test(price.id)) return null;
  return { id: item.id, customer: item.customer, status: item.status, priceId: price.id,
    accountId: metadata.abg_account_id, cancelAtPeriodEnd: item.cancel_at_period_end === true, livemode: item.livemode };
}

export async function stripeApi(secret: string, path: string, params?: URLSearchParams, idempotencyKey?: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? "POST" : "GET",
    headers: { authorization: `Bearer ${secret}`, ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
    ...(params ? { body: params.toString() } : {}),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Stripe API ${response.status}`);
  return await response.json() as Record<string, unknown>;
}

export function stripeHostedUrl(value: unknown, hostname: string): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === hostname && !url.username && !url.password && !url.port ? url.toString() : null;
  } catch { return null; }
}

export async function activeSubscription(db: D1Database, accountId: string, livemode: boolean, priceId: string): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 FROM billing_subscriptions s JOIN billing_customer_modes c ON c.account_id = s.account_id AND c.stripe_customer_id = s.stripe_customer_id AND c.livemode = s.livemode WHERE s.account_id = ? AND s.livemode = ? AND s.price_id = ? AND s.status = 'active' LIMIT 1").bind(accountId, livemode ? 1 : 0, priceId).first());
}

export async function liveSubscription(db: D1Database, accountId: string, livemode: boolean): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 FROM billing_subscriptions WHERE account_id = ? AND livemode = ? AND status NOT IN ('canceled', 'incomplete_expired') LIMIT 1").bind(accountId, livemode ? 1 : 0).first());
}

export type CheckoutOwner = { sessionId: string; accountId: string; customerId: string; livemode: boolean };

/** Validate Stripe's retrieved object against our server-owned checkout row. */
export function ownedCheckout(value: Record<string, unknown>, owner: CheckoutOwner, paid = false): boolean {
  const metadata = value.metadata && typeof value.metadata === "object" ? value.metadata as Record<string, unknown> : {};
  return value.id === owner.sessionId && sessionMatchesMode(value.id, owner.livemode) && value.livemode === owner.livemode
    && value.mode === "subscription" && value.customer === owner.customerId
    && value.client_reference_id === owner.accountId && metadata.abg_account_id === owner.accountId && metadata.abg_product === "creator_growth"
    && (!paid || (value.status === "complete" && value.payment_status === "paid" && typeof value.subscription === "string" && stripeId.subscription.test(value.subscription)));
}

export function ownedSubscription(value: BillingSubscription | null, owner: { accountId: string; customerId: string; livemode: boolean }, priceId: string): value is BillingSubscription {
  return Boolean(value && value.accountId === owner.accountId && value.customer === owner.customerId && value.livemode === owner.livemode && value.priceId === priceId);
}

export async function storeBillingSubscription(db: D1Database, current: BillingSubscription, eventCreated: number, eventId: string, observedAt = Date.now()): Promise<void> {
  // Both callers retrieve current Stripe state. Order those observations rather
  // than old webhook creation dates, and never let a slower earlier fetch win.
  const now = observedAt;
  await db.prepare("INSERT INTO billing_subscriptions (stripe_subscription_id, account_id, stripe_customer_id, status, price_id, cancel_at_period_end, last_event_created, last_event_id, created_at, updated_at, livemode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(stripe_subscription_id) DO UPDATE SET status = excluded.status, price_id = excluded.price_id, cancel_at_period_end = excluded.cancel_at_period_end, last_event_created = excluded.last_event_created, last_event_id = excluded.last_event_id, updated_at = excluded.updated_at, livemode = excluded.livemode WHERE billing_subscriptions.account_id = excluded.account_id AND billing_subscriptions.stripe_customer_id = excluded.stripe_customer_id AND (billing_subscriptions.livemode IS NULL OR billing_subscriptions.livemode = excluded.livemode) AND billing_subscriptions.updated_at <= excluded.updated_at")
    .bind(current.id, current.accountId, current.customer, current.status, current.priceId, current.cancelAtPeriodEnd ? 1 : 0, eventCreated, eventId, now, now, current.livemode ? 1 : 0).run();
}

/** Recover a paid checkout when its webhook is delayed, using only owned stored IDs. */
export async function reconcileCheckout(db: D1Database, secret: string, priceId: string, accountId: string): Promise<boolean> {
  const livemode = stripeMode(secret);
  if (livemode === null) return false;
  const mode = livemode ? 1 : 0;
  const saved = await db.prepare("SELECT s.session_id AS sessionId, s.stripe_customer_id AS customerId FROM billing_checkout_sessions s JOIN billing_customer_modes c ON c.account_id = s.account_id AND c.stripe_customer_id = s.stripe_customer_id AND c.livemode = s.livemode WHERE s.account_id = ? AND s.livemode = ? ORDER BY s.created_at DESC LIMIT 1")
    .bind(accountId, mode).first<{ sessionId: string; customerId: string }>();
  const legacy = !saved ? await db.prepare("SELECT s.stripe_subscription_id AS subscriptionId, s.stripe_customer_id AS customerId FROM billing_subscriptions s JOIN billing_customers c ON c.account_id = s.account_id AND c.stripe_customer_id = s.stripe_customer_id WHERE s.account_id = ? AND s.livemode IS NULL ORDER BY s.updated_at DESC LIMIT 1")
    .bind(accountId).first<{ subscriptionId: string; customerId: string }>() : null;
  if (!saved && !legacy) return false;
  if (saved && !sessionMatchesMode(saved.sessionId, livemode)) return false;
  const now = Date.now();
  const attempt = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
    .bind(`billing_reconcile:${mode}:${accountId}`, now, now - 30_000, now - 30_000).first<{ attempts: number }>();
  if ((attempt?.attempts ?? 2) > 1) return false;
  let subscriptionId: string;
  const owner = { accountId, customerId: saved?.customerId ?? legacy!.customerId, livemode };
  if (saved) {
    const checkout = await stripeApi(secret, `checkout/sessions/${encodeURIComponent(saved.sessionId)}`);
    if (!ownedCheckout(checkout, { ...owner, sessionId: saved.sessionId }, true)) return false;
    subscriptionId = String(checkout.subscription);
  } else {
    if (!stripeId.customer.test(owner.customerId) || !stripeId.subscription.test(legacy!.subscriptionId)) return false;
    const customer = await stripeApi(secret, `customers/${encodeURIComponent(owner.customerId)}`);
    const metadata = customer.metadata && typeof customer.metadata === "object" ? customer.metadata as Record<string, unknown> : {};
    if (customer.id !== owner.customerId || customer.livemode !== livemode || customer.deleted === true || metadata.abg_account_id !== accountId) return false;
    subscriptionId = legacy!.subscriptionId;
  }
  const observedAt = Date.now();
  const current = parseBillingSubscription(await stripeApi(secret, `subscriptions/${encodeURIComponent(subscriptionId)}`));
  if (!ownedSubscription(current, owner, priceId) || current.id !== subscriptionId) return false;
  if (!saved) {
    await db.prepare("INSERT INTO billing_customer_modes (account_id, livemode, stripe_customer_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, livemode) DO NOTHING")
      .bind(accountId, mode, owner.customerId, now).run();
    const mapping = await db.prepare("SELECT stripe_customer_id AS id FROM billing_customer_modes WHERE account_id = ? AND livemode = ?").bind(accountId, mode).first<{ id: string }>();
    if (mapping?.id !== owner.customerId) return false;
  }
  await storeBillingSubscription(db, current, Math.floor(observedAt / 1000), `reconcile:${saved?.sessionId ?? subscriptionId}`, observedAt);
  return activeSubscription(db, accountId, livemode, priceId);
}
