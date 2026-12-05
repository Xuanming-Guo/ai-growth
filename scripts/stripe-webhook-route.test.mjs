import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const secret = "whsec_fixture_only";
const env = { STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_WEBHOOK_SECRET: secret, STRIPE_SUBSCRIPTION_PRICE_ID: "price_123" };
const moduleUrl = text => `data:text/javascript,${encodeURIComponent(text)}`;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "cloudflare:workers") return { shortCircuit: true, url: moduleUrl(`export const env = ${JSON.stringify(env)};`) };
  if (specifier === "@/lib/server") return { shortCircuit: true, url: moduleUrl("export const database = () => globalThis.webhookFixture.db; export const apiJson = (data,status=200) => Response.json(data,{status});") };
  if (["@/lib/stripe-billing", "@/lib/stripe-webhook"].includes(specifier)) return { shortCircuit: true, url: new URL(`../lib/${specifier.split("/").pop()}.ts`, import.meta.url).href };
  return nextResolve(specifier, context);
} });
const { POST } = await import("../app/api/stripe/webhook/route.ts");
const { activeSubscription } = await import("../lib/stripe-billing.ts");
const accountId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const subscription = { id: "sub_fixture", customer: "cus_fixture", livemode: false, status: "active", metadata: { abg_product: "creator_growth", abg_account_id: accountId }, items: { data: [{ price: { id: "price_123" } }] } };
async function signedRequest(event) {
  const body = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`)));
  const header = `t=${timestamp},v1=${Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("")}`;
  return new Request("https://abg.example/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": header }, body });
}

test("signed webhook validates envelope, object and retrieved subscription mode before granting access", async context => {
  const sql = new DatabaseSync(":memory:");
  context.after(() => { sql.close(); delete globalThis.webhookFixture; });
  sql.exec("CREATE TABLE auth_accounts(id TEXT PRIMARY KEY);");
  sql.prepare("INSERT INTO auth_accounts VALUES (?)").run(accountId);
  for (const name of ["0037_creator_billing.sql", "0040_billing_modes.sql"]) sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), "utf8"));
  sql.prepare("INSERT INTO billing_customer_modes VALUES (?, 0, 'cus_fixture', 1)").run(accountId);
  const db = { prepare(query) { return { bind(...args) { return {
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  }; } }; } };
  globalThis.webhookFixture = { db };
  let retrieved = subscription, fetches = 0;
  context.mock.method(globalThis, "fetch", async () => { fetches++; return Response.json(retrieved); });
  const event = { id: "evt_fixture", created: Math.floor(Date.now() / 1000), type: "customer.subscription.updated", livemode: false, data: { object: subscription } };
  assert.equal((await POST(new Request("https://abg.example/api/stripe/webhook", { method: "POST", body: JSON.stringify(event) }))).status, 400);
  assert.equal((await POST(await signedRequest({ ...event, livemode: true }))).status, 200);
  assert.equal(fetches, 0, "wrong-mode signed envelope is ignored before API access");
  assert.equal((await POST(await signedRequest({ ...event, data: { object: { ...subscription, livemode: true } } }))).status, 400);
  assert.equal(fetches, 0);
  retrieved = { ...subscription, livemode: true };
  assert.equal((await POST(await signedRequest(event))).status, 200);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false);
  retrieved = { ...subscription, metadata: { ...subscription.metadata, abg_account_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" } };
  assert.equal((await POST(await signedRequest(event))).status, 400);
  retrieved = subscription;
  assert.equal((await POST(await signedRequest(event))).status, 200);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), true);
  assert.equal(await activeSubscription(db, accountId, true, "price_123"), false);
  retrieved = { ...subscription, status: "canceled" };
  assert.equal((await POST(await signedRequest({ ...event, created: event.created - 100 }))).status, 200);
  assert.equal(await activeSubscription(db, accountId, false, "price_123"), false, "current cancellation wins despite old event timestamp");
});
