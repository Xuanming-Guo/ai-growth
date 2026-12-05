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
};

/** Only our creator plan subscriptions, associated with an existing account, grant access. */
export function parseBillingSubscription(value: unknown): BillingSubscription | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata as Record<string, unknown> : {};
  const items = item.items && typeof item.items === "object" ? item.items as Record<string, unknown> : {};
  const first = Array.isArray(items.data) ? items.data[0] as Record<string, unknown> | undefined : undefined;
  const price = first?.price && typeof first.price === "object" ? first.price as Record<string, unknown> : {};
  if (typeof item.id !== "string" || !stripeId.subscription.test(item.id)
    || typeof item.customer !== "string" || !stripeId.customer.test(item.customer)
    || typeof item.status !== "string" || !["active", "canceled", "incomplete", "incomplete_expired", "past_due", "paused", "trialing", "unpaid"].includes(item.status)
    || metadata.abg_product !== "creator_growth"
    || typeof metadata.abg_account_id !== "string" || !/^[0-9a-f-]{36}$/.test(metadata.abg_account_id)
    || typeof price.id !== "string" || !stripeId.price.test(price.id)) return null;
  return { id: item.id, customer: item.customer, status: item.status, priceId: price.id,
    accountId: metadata.abg_account_id, cancelAtPeriodEnd: item.cancel_at_period_end === true };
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
    return url.protocol === "https:" && url.hostname === hostname ? url.toString() : null;
  } catch { return null; }
}

export async function activeSubscription(db: D1Database, accountId: string): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 FROM billing_subscriptions WHERE account_id = ? AND status IN ('active', 'trialing') LIMIT 1").bind(accountId).first());
}

export async function liveSubscription(db: D1Database, accountId: string): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 FROM billing_subscriptions WHERE account_id = ? AND status NOT IN ('canceled', 'incomplete_expired') LIMIT 1").bind(accountId).first());
}
