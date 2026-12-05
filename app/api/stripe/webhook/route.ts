import { env } from "cloudflare:workers";
import { apiJson, database } from "@/lib/server";
import { ownedCheckout, parseBillingSubscription, storeBillingSubscription, stripeApi, stripeId, stripeMode } from "@/lib/stripe-billing";
import { verifyStripeSignature } from "@/lib/stripe-webhook";

const maxWebhookBytes = 256 * 1024;

async function rawBody(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxWebhookBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

/** Signed Stripe snapshots update account entitlements; redirect URLs never do. */
export async function POST(request: Request) {
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripeSecret = env.STRIPE_SECRET_KEY?.trim();
  const livemode = stripeMode(stripeSecret);
  const priceId = env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
  if (!secret || !stripeSecret || livemode === null || !priceId) return apiJson({ error: "Webhook is not configured." }, 503);
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > maxWebhookBytes) return apiJson({ error: "Payload too large." }, 413);
  const body = await rawBody(request).catch(() => null);
  if (!body) return apiJson({ error: "Payload too large or unreadable." }, 413);
  if (!(await verifyStripeSignature(body, request.headers.get("stripe-signature"), secret))) {
    return apiJson({ error: "Invalid Stripe signature." }, 400);
  }

  let event: unknown;
  try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
  catch { return apiJson({ error: "Invalid event payload." }, 400); }
  if (!event || typeof event !== "object") return apiJson({ error: "Invalid event." }, 400);
  const envelope = event as { id?: unknown; type?: unknown; created?: unknown; livemode?: unknown; data?: { object?: unknown } };
  if (typeof envelope.id !== "string" || !stripeId.event.test(envelope.id) || !Number.isSafeInteger(envelope.created)) return apiJson({ error: "Invalid event ID or time." }, 400);
  if (envelope.livemode !== livemode) return apiJson({ received: true });
  const object = envelope.data?.object;
  if (!object || typeof object !== "object") return apiJson({ received: true });
  const row = object as Record<string, unknown>;
  if (row.livemode !== livemode) return apiJson({ error: "Event object mode mismatch." }, 400);
  let subscriptionId: string | null = null;
  const db = database();
  if (envelope.type === "checkout.session.completed") {
    const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
    if (row.mode !== "subscription" || row.payment_status !== "paid" || metadata.abg_product !== "creator_growth"
      || typeof row.id !== "string" || !stripeId.session.test(row.id)
      || typeof row.customer !== "string" || !stripeId.customer.test(row.customer)
      || typeof row.subscription !== "string" || !stripeId.subscription.test(row.subscription)) return apiJson({ received: true });
    const known = await db.prepare("SELECT account_id AS accountId, stripe_customer_id AS customerId FROM billing_checkout_sessions WHERE session_id = ? AND livemode = ?").bind(row.id, livemode ? 1 : 0).first<{ accountId: string; customerId: string }>();
    if (!known) return apiJson({ error: "Checkout session has not been stored yet." }, 503);
    if (!ownedCheckout(row, { ...known, sessionId: row.id, livemode }, true)) return apiJson({ error: "Checkout owner mismatch." }, 400);
    subscriptionId = row.subscription;
  } else if (typeof envelope.type === "string" && ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed"].includes(envelope.type)) {
    if (typeof row.id === "string" && stripeId.subscription.test(row.id)) subscriptionId = row.id;
  } else return apiJson({ received: true });
  if (!subscriptionId) return apiJson({ received: true });
  try {
    // Fetch current state because Stripe does not guarantee event ordering.
    const observedAt = Date.now();
    const current = parseBillingSubscription(await stripeApi(stripeSecret, `subscriptions/${encodeURIComponent(subscriptionId)}`));
    if (!current || current.id !== subscriptionId || current.livemode !== livemode) return apiJson({ received: true });
    const customer = await db.prepare("SELECT account_id AS accountId FROM billing_customer_modes WHERE stripe_customer_id = ? AND livemode = ?").bind(current.customer, livemode ? 1 : 0).first<{ accountId: string }>();
    if (!customer || customer.accountId !== current.accountId) return apiJson({ error: "Subscription owner mismatch." }, 400);
    if (envelope.type === "checkout.session.completed" && current.customer !== row.customer) return apiJson({ error: "Checkout customer mismatch." }, 400);
    await storeBillingSubscription(db, current, envelope.created as number, envelope.id, observedAt);
    return apiJson({ received: true });
  } catch (cause) {
    console.warn("Stripe webhook storage failed:", cause instanceof Error && /^Stripe API \d{3}$/.test(cause.message) ? cause.message : cause instanceof Error ? cause.name : "unknown");
    return apiJson({ error: "Could not update subscription yet." }, 503);
  }
}
