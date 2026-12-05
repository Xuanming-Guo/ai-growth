/** Only an active fixed GBP recurring Price is eligible for subscriptions. */
export async function subscriptionPrice(secret: string, priceId: string): Promise<{ amountPence: number; currency: "gbp"; interval: "month" | "year" } | null> {
  const response = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(priceId)}`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return null;
  const price = await response.json() as Record<string, unknown>;
  const recurring = price.recurring && typeof price.recurring === "object" ? price.recurring as Record<string, unknown> : {};
  if (price.id !== priceId || price.active !== true || price.type !== "recurring" || price.currency !== "gbp" || !Number.isSafeInteger(price.unit_amount) || (price.unit_amount as number) <= 0 || !["month", "year"].includes(String(recurring.interval)) || recurring.interval_count !== 1) return null;
  return { amountPence: price.unit_amount as number, currency: "gbp", interval: recurring.interval as "month" | "year" };
}
