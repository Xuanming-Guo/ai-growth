import assert from "node:assert/strict";
import test from "node:test";
import { subscriptionPrice } from "../lib/stripe-price.ts";
import { acquireCheckoutLock, releaseCheckoutLock } from "../lib/stripe-checkout-lock.ts";
import { parseBillingSubscription, stripeHostedUrl } from "../lib/stripe-billing.ts";
import { verifyStripeSignature } from "../lib/stripe-webhook.ts";

test("only active fixed GBP recurring prices are offered", async (context) => {
  let body = { id: "price_123", active: true, type: "recurring", currency: "gbp", unit_amount: 2500, recurring: { interval: "month", interval_count: 1 } };
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body)));
  assert.deepEqual(await subscriptionPrice("sk_test_example", "price_123"), { amountPence: 2500, currency: "gbp", interval: "month" });
  for (const update of [{ type: "one_time" }, { currency: "usd" }, { active: false }, { unit_amount: 0 }, { recurring: { interval: "month", interval_count: 2 } }]) {
    body = { ...body, ...update };
    assert.equal(await subscriptionPrice("sk_test_example", "price_123"), null);
    body = { id: "price_123", active: true, type: "recurring", currency: "gbp", unit_amount: 2500, recurring: { interval: "month", interval_count: 1 } };
  }
});

test("only account-tagged creator subscriptions parse, and hosted URLs stay on Stripe", () => {
  const sub = { id: "sub_123", customer: "cus_123", status: "active", metadata: { abg_product: "creator_growth", abg_account_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }, items: { data: [{ price: { id: "price_123" } }] } };
  assert.equal(parseBillingSubscription(sub)?.accountId, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  assert.equal(parseBillingSubscription({ ...sub, metadata: {} }), null);
  assert.equal(parseBillingSubscription({ ...sub, items: { data: [] } }), null);
  assert.equal(stripeHostedUrl("https://evil.com/", "checkout.stripe.com"), null);
});

test("webhook signatures reject changed bytes and replayed timestamps", async () => {
  const secret = "whsec_test_secret", now = 1_800_000_000_000, t = now / 1000;
  const payload = new TextEncoder().encode('{"id":"evt_123"}');
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${new TextDecoder().decode(payload)}`)));
  const header = `t=${t},v1=${Array.from(sig, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  assert.equal(await verifyStripeSignature(payload, header, secret, now), true);
  assert.equal(await verifyStripeSignature(new TextEncoder().encode("{}"), header, secret, now), false);
  assert.equal(await verifyStripeSignature(payload, header, secret, now + 301_000), false);
});

test("stale lock takeover changes ownership; first request cannot release it", async () => {
  let lock = null;
  const db = { prepare(sql) { return { bind(...args) { return {
    async first() { return lock ? { requestId: lock.requestId, startedAt: lock.startedAt } : null; },
    async run() {
      if (sql.startsWith("INSERT")) { if (lock) return { meta: { changes: 0 } }; lock = { accountId: args[0], requestId: args[1], startedAt: args[2] }; return { meta: { changes: 1 } }; }
      if (sql.startsWith("UPDATE")) { if (!lock || lock.accountId !== args[2] || lock.requestId !== args[3] || lock.startedAt !== args[4]) return { meta: { changes: 0 } }; lock = { accountId: args[2], requestId: args[0], startedAt: args[1] }; return { meta: { changes: 1 } }; }
      if (sql.startsWith("DELETE")) { if (lock?.accountId === args[0] && lock.requestId === args[1]) lock = null; return { meta: { changes: 1 } }; }
      throw new Error("unexpected SQL");
    },
  }; } }; } };
  const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", now = 1_800_000_000_000;
  const first = await acquireCheckoutLock(db, id, now);
  assert.equal(await acquireCheckoutLock(db, id, now + 1000), null);
  const second = await acquireCheckoutLock(db, id, now + 121_000);
  assert.notEqual(first, second);
  await releaseCheckoutLock(db, id, first);
  assert.equal(await acquireCheckoutLock(db, id, now + 122_000), null);
  await releaseCheckoutLock(db, id, second);
  assert.ok(await acquireCheckoutLock(db, id, now + 123_000));
});
