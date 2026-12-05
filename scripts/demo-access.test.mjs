import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const moduleUrl = text => `data:text/javascript,${encodeURIComponent(text)}`;
const draft = "Subject: A relevant partnership\n\nHi team,\n\nHere is my creator background.\nMy evidence is attached.\n\nThis is the full proposal after the sixth line.\nThanks.";
const fixture = { account: null, authCalls: 0, databaseCalls: 0, db: null };
globalThis.demoFixture = fixture;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "cloudflare:workers") return { shortCircuit: true, url: moduleUrl("export const env = {STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_SUBSCRIPTION_PRICE_ID:'price_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',STRIPE_PORTAL_LOGIN_URL:'https://billing.stripe.com/fixture'};") };
  if (specifier === "@/lib/auth") return { shortCircuit: true, url: moduleUrl("export const getAccount = async () => {globalThis.demoFixture.authCalls++; return globalThis.demoFixture.account;}; export const allowAuthAttempt = async () => true;") };
  if (specifier === "@/lib/server") return { shortCircuit: true, url: moduleUrl("export const database = () => {globalThis.demoFixture.databaseCalls++; return globalThis.demoFixture.db;}; export const apiJson = (data,status=200) => Response.json(data,{status}); export const sameOrigin = () => true; export const session = () => ({id:'fixture',cookie:null}); export const safeId = id => /^[a-f0-9-]{36}$/.test(id);") };
  if (specifier === "@/lib/affiliate-research") return { shortCircuit: true, url: moduleUrl(`export const researchAffiliatePrograms = async () => ({status:'available',programs:[{name:'Fixture official program',applicationDraft:${JSON.stringify(draft)}}]});`) };
  if (specifier === "@/lib/account-context") return { shortCircuit: true, url: moduleUrl("export const researchAccountContext = async () => ({status:'available',accountNiche:'local fitness',captionInference:'Fixture fitness posts',externalFacts:[],location:{name:'London',basis:'official_source',sourceUrls:['https://example.com/']}});") };
  if (specifier === "@/lib/monitor-business") return { shortCircuit: true, url: moduleUrl("export const cachedLocalBusinesses = async () => ({status:'available',leads:[{name:'Fixture Gym',businessScope:'single_location',website:'https://example.com/',contactEmail:'hello@example.com'}]}); export const discoverLocalBusinesses = async () => {throw new Error('Unexpected live research');};") };
  if (specifier.startsWith("@/lib/")) return { shortCircuit: true, url: new URL(`../lib/${specifier.slice(6)}.ts`, import.meta.url).href };
  if (specifier === "./shared" && context.parentURL.endsWith("/api/deals/route.ts")) return { shortCircuit: true, url: new URL("../app/api/deals/shared.ts", import.meta.url).href };
  return nextResolve(specifier, context);
} });
const { DEMO_ACCESS } = await import("../lib/demo-access.ts");
const { outreachAccess, outreachConfigured, protectOutreachDraft } = await import("../lib/outreach-access.ts");
const billing = await import("../app/api/billing/status/route.ts");
const checkout = await import("../app/api/billing/checkout/route.ts");
const deals = await import("../app/api/deals/route.ts");
const affiliates = await import("../app/api/agent/affiliate-programs/route.ts");
const leads = await import("../app/api/agent/prepared-video/leads/route.ts");
const request = (path, body) => new Request(`https://abg.example${path}`, body ? { method: "POST", body: JSON.stringify(body) } : undefined);

test("public demo exposes complete drafts despite Stripe configuration without entitlement queries", async context => {
  context.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected paid service request"); });
  assert.equal(DEMO_ACCESS, true);
  assert.equal(outreachConfigured(), false);
  const before = fixture.authCalls;
  const access = await outreachAccess(request("/"), { prepare() { throw new Error("Unexpected entitlement database query"); } });
  assert.equal(access.fullDraftAccess, true); assert.equal(access.configured, false);
  assert.equal(fixture.authCalls, before, "public draft access does not require sign-in");
  const output = protectOutreachDraft(draft, access.fullDraftAccess);
  assert.equal(output.draft, draft); assert.equal(output.draftLocked, false);
});

test("demo billing hides checkout and never calls Stripe or billing storage", async context => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => { calls++; throw new Error("Unexpected Stripe call"); });
  const before = fixture.databaseCalls;
  for (const account of [null, { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }]) {
    fixture.account = account;
    const status = await billing.GET(request("/api/billing/status"));
    assert.equal(status.status, 200);
    const data = await status.json();
    assert.equal(data.signedIn, Boolean(account)); assert.equal(data.demoAccess, true);
    assert.equal(data.configured, false); assert.equal(data.checkoutReady, false);
    assert.equal(data.active, false); assert.equal(data.fullDraftAccess, true);
    assert.equal(data.portalLoginUrl, undefined);
    const result = await checkout.POST(request("/api/billing/checkout", {}));
    assert.equal(result.status, 403); assert.equal((await result.json()).demoAccess, true);
  }
  fixture.account = null;
  assert.equal(calls, 0); assert.equal(fixture.databaseCalls, before);
});

test("anonymous business and affiliate responses contain full unlocked drafts", async context => {
  context.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected live research"); });
  fixture.account = null;
  fixture.db = { prepare(sql) { return { bind() { return {
    async first() { assert.match(sql, /FROM public_tiktok_scans/); return { status: "ready", postCount: 3, requestedAt: 100 }; },
    async all() { assert.match(sql, /FROM public_tiktok_posts/); return { results: [100, 200, 300].map((views, index) => ({ videoId: `765463167101000424${index}`, views, caption: "Fitness at a local gym", postedAt: 100, analysisJson: null })) }; },
  }; } }; } };
  const businessResponse = await leads.POST(request("/api/agent/prepared-video/leads", { handle: "fixture_creator" }));
  assert.equal(businessResponse.status, 200);
  const business = await businessResponse.json();
  assert.equal(business.leads.length, 1); assert.equal(business.leads[0].emailDraftLocked, false);
  assert.match(business.leads[0].emailDraft, /Would you be open to discussing/);
  assert.ok(business.leads[0].emailDraft.length > business.leads[0].emailDraftPreview.length);
  assert.equal(business.outreachAccess.configured, false);
  const affiliateResponse = await affiliates.POST(request("/api/agent/affiliate-programs", { handle: "fixture_creator" }));
  const affiliate = await affiliateResponse.json();
  assert.equal(affiliateResponse.status, 200); assert.equal(affiliate.billingConfigured, false);
  assert.equal(affiliate.programs[0].applicationDraft, draft); assert.equal(affiliate.programs[0].applicationDraftLocked, false);
});

test("demo access does not expose or save another user's private deals anonymously", async () => {
  fixture.account = null;
  const before = fixture.databaseCalls;
  assert.equal((await deals.GET(request("/api/deals"))).status, 401);
  assert.equal((await deals.POST(request("/api/deals", {}))).status, 401);
  assert.equal(fixture.databaseCalls, before);
});
