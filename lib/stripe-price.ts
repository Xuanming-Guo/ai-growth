import { stripeMode } from "@/lib/stripe-billing";

type SubscriptionPrice = { amountPence: number; currency: "gbp"; interval: "month" | "year" };
const prices = new Map<string, { until: number; value: Promise<SubscriptionPrice | null> }>();

/** Bound Stripe reads across status polling; keys are hashes, never raw credentials. */
export async function subscriptionPrice(secret: string, priceId: string, options: { cacheMs?: number } = {}): Promise<SubscriptionPrice | null> {
  if (stripeMode(secret) === null || !/^price_[A-Za-z0-9]+$/.test(priceId)) return null;
  const cacheMs = options.cacheMs ?? 30_000;
  if (cacheMs <= 0) return fetchPrice(secret, priceId);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}:${priceId}`)));
  const key = Array.from(digest, value => value.toString(16).padStart(2, "0")).join("");
  const cached = prices.get(key);
  if (cached && cached.until > Date.now()) return cached.value;
  if (prices.size >= 32) prices.delete(prices.keys().next().value!);
  const value = fetchPrice(secret, priceId).catch(() => null);
  prices.set(key, { until: Date.now() + Math.min(cacheMs, 30_000), value });
  return value;
}

/** Only a current-mode active fixed GBP recurring Price is eligible. */
async function fetchPrice(secret: string, priceId: string): Promise<SubscriptionPrice | null> {
  const response = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(priceId)}`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return null;
  const price = await response.json() as Record<string, unknown>;
  const recurring = price.recurring && typeof price.recurring === "object" ? price.recurring as Record<string, unknown> : {};
  if (price.livemode !== stripeMode(secret) || price.id !== priceId || price.active !== true || price.type !== "recurring" || price.currency !== "gbp" || price.billing_scheme !== "per_unit" || recurring.usage_type !== "licensed" || price.custom_unit_amount != null || !Number.isSafeInteger(price.unit_amount) || (price.unit_amount as number) <= 0 || !["month", "year"].includes(String(recurring.interval)) || recurring.interval_count !== 1) return null;
  return { amountPence: price.unit_amount as number, currency: "gbp", interval: recurring.interval as "month" | "year" };
}
