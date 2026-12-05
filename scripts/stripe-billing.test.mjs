import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { acquireCheckoutLock, releaseCheckoutLock } from "../lib/stripe-checkout-lock.ts";
import { activeSubscription, liveSubscription, ownedCheckout, ownedSubscription, parseBillingSubscription, reconcileCheckout, storeBillingSubscription, stripeHostedUrl, stripeMode } from "../lib/stripe-billing.ts";
import { verifyStripeSignature } from "../lib/stripe-webhook.ts";
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/stripe-billing") return { url: new URL("../lib/stripe-billing.ts", import.meta.url).href, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { subscriptionPrice } = await import("../lib/stripe-price.ts");
const accountId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const goodPrice = { id: "price_123", active: true, livemode: false, type: "recurring", billing_scheme: "per_unit", currency: "gbp", unit_amount: 2500, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } };
const goodSubscription = { id: "sub_123", customer: "cus_123", status: "active", livemode: false, metadata: { abg_product: "creator_growth", abg_account_id: accountId }, items: { data: [{ price: { id: "price_123" } }] } };
const goodCheckout = { id: "cs_test_123", customer: "cus_123", livemode: false, mode: "subscription", status: "complete", payment_status: "paid", subscription: "sub_123", client_reference_id: accountId, metadata: { abg_product: "creator_growth", abg_account_id: accountId } };

function billingDb() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE auth_accounts(id TEXT PRIMARY KEY); CREATE TABLE auth_attempts(key TEXT PRIMARY KEY, attempts INTEGER, window_started_at INTEGER);");
  sql.prepare("INSERT INTO auth_accounts VALUES (?)").run(accountId);
  sql.exec(readFileSync(new URL("../drizzle/0037_creator_billing.sql", import.meta.url), "utf8"));
  sql.exec(readFileSync(new URL("../drizzle/0040_billing_modes.sql", import.meta.url), "utf8"));
  const db = { prepare(query) { return { bind(...args) { return {
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  }; } }; } };
  return { db, sql };
}

function seedCheckout(sql) {
  sql.prepare("INSERT INTO billing_customer_modes VALUES (?, 0, 'cus_123', 1)").run(accountId);
  sql.prepare("INSERT INTO billing_checkout_sessions VALUES ('cs_test_123', ?, 'cus_123', 'https://checkout.stripe.com/test', 1, 1, 0)").run(accountId);
}

test("only active fixed GBP recurring prices are offered", async (context) => {
  let body = goodPrice;
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(body)));
  assert.deepEqual(await subscriptionPrice("sk_test_example", "price_123", { cacheMs: 0 }), { amountPence: 2500, currency: "gbp", interval: "month" });
  for (const update of [{ livemode: true }, { type: "one_time" }, { currency: "usd" }, { active: false }, { unit_amount: 0 }, { billing_scheme: "tiered" }, { recurring: { interval: "month", interval_count: 1, usage_type: "metered" } }, { recurring: { interval: "month", interval_count: 2 } }]) {
    body = { ...body, ...update };
    assert.equal(await subscriptionPrice("sk_test_example", "price_123", { cacheMs: 0 }), null);
    body = goodPrice;
  }
});

test("only account-tagged creator subscriptions parse, and hosted URLs stay on Stripe", () => {
  const sub = goodSubscription;
  assert.equal(parseBillingSubscription(sub)?.accountId, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  assert.equal(parseBillingSubscription({ ...sub, metadata: {} }), null);
  assert.equal(parseBillingSubscription({ ...sub, items: { data: [] } }), null);
  assert.equal(parseBillingSubscription({ ...sub, livemode: undefined }), null);
  assert.equal(stripeHostedUrl("https://evil.com/", "checkout.stripe.com"), null);
});

test("credentials select explicit test/live namespaces and unknown keys fail closed", () => {
  assert.equal(stripeMode("sk_test_example"), false);
  assert.equal(stripeMode("rk_live_example"), true);
  for (const value of [undefined, "", "pk_test_example", "sk_example", "sk_live_"]) assert.equal(stripeMode(value), null);
});

test("checkout ownership requires the stored account, customer, product, mode and paid state", () => {
  const owner = { sessionId: "cs_test_123", accountId, customerId: "cus_123", livemode: false };
  assert.equal(ownedCheckout(goodCheckout, owner, true), true);
  for (const update of [{ livemode: true }, { id: "cs_live_123" }, { customer: "cus_other" }, { client_reference_id: "wrong" }, { metadata: {} }, { status: "open" }, { payment_status: "unpaid" }]) {
    assert.equal(ownedCheckout({ ...goodCheckout, ...update }, owner, true), false);
  }
  const subscription = parseBillingSubscription(goodSubscription);
  assert.equal(ownedSubscription(subscription, owner, "price_123"), true);
  assert.equal(ownedSubscription(subscription, { ...owner, livemode: true }, "price_123"), false);
  assert.equal(ownedSubscription(subscription, owner, "price_other"), false);
});

test("paid checkout reconciliation grants only its matching mode and configured plan", async context => {
  const { db, sql } = billingDb();
  context.after(() => sql.close());
  seedCheckout(sql);
  let calls = 0;
  context.mock.method(globalThis, "fetch", async url => {
    calls++;
    return Response.json(String(url).includes("checkout/sessions/") ? goodCheckout : goodSubscription);
  });
  assert.equal(await reconcileCheckout(db, "sk_test_example", "price_123", accountId), true);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), true);
  assert.equal(await activeSubscription(db, accountId, true, "price_123"), false);
  assert.equal(await activeSubscription(db, accountId, false, "price_other"), false);
  assert.equal(await liveSubscription(db, accountId, true), false);
  assert.equal(await reconcileCheckout(db, "sk_test_example", "price_123", accountId), false);
  assert.equal(calls, 2, "status polling is throttled before Stripe requests");
});

test("reconciliation rejects another account or mode without persisting entitlement", async context => {
  for (const change of [{ customer: "cus_other" }, { livemode: true }, { metadata: { abg_product: "creator_growth", abg_account_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" } }]) {
    const { db, sql } = billingDb();
    seedCheckout(sql);
    context.mock.method(globalThis, "fetch", async url => Response.json(String(url).includes("checkout/sessions/") ? goodCheckout : { ...goodSubscription, ...change }));
    assert.equal(await reconcileCheckout(db, "sk_test_example", "price_123", accountId), false);
    assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM billing_subscriptions").get().count, 0);
    sql.close();
  }
});

test("current cancellation and price changes revoke access even from delayed events", async context => {
  const { db, sql } = billingDb();
  context.after(() => sql.close());
  seedCheckout(sql);
  const current = parseBillingSubscription(goodSubscription);
  await storeBillingSubscription(db, current, 200, "reconcile:example", 200_000);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), true);
  await storeBillingSubscription(db, { ...current, status: "canceled" }, 100, "evt_delayed", 210_000);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false);
  await storeBillingSubscription(db, current, 220, "evt_slow_earlier_fetch", 205_000);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false, "earlier observation cannot restore canceled access");
  await storeBillingSubscription(db, { ...current, priceId: "price_other" }, 100, "evt_price_changed", 220_000);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false);
  assert.equal(await activeSubscription(db, accountId, false, "price_other"), true);
});

test("legacy subscriptions stay locked until Stripe verifies customer, account and mode", async context => {
  const { db, sql } = billingDb();
  context.after(() => sql.close());
  sql.prepare("INSERT INTO billing_customers VALUES (?, 'cus_123', 1)").run(accountId);
  sql.prepare("INSERT INTO billing_subscriptions VALUES ('sub_123', ?, 'cus_123', 'active', 'price_123', 0, 1, 'evt_old', 1, 1, NULL)").run(accountId);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false);
  context.mock.method(globalThis, "fetch", async url => Response.json(String(url).includes("customers/")
    ? { id: "cus_123", livemode: false, metadata: { abg_account_id: accountId } } : goodSubscription));
  assert.equal(await reconcileCheckout(db, "sk_test_example", "price_123", accountId), true);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), true);
  assert.equal(await activeSubscription(db, accountId, true, "price_123"), false);
});

test("price status cache deduplicates requests and separates secret modes", async context => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    calls++;
    return Response.json({ ...goodPrice, id: "price_cache", livemode: options.headers.authorization.includes("sk_live") });
  });
  await Promise.all([subscriptionPrice("sk_test_cache", "price_cache"), subscriptionPrice("sk_test_cache", "price_cache")]);
  assert.equal(calls, 1);
  await subscriptionPrice("sk_live_cache", "price_cache");
  assert.equal(calls, 2);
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
