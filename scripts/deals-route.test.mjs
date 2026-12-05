import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const moduleUrl = text => `data:text/javascript,${encodeURIComponent(text)}`;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/auth") return { shortCircuit: true, url: moduleUrl("export const getAccount = async () => globalThis.dealsFixture.account; export const allowAuthAttempt = async () => { globalThis.dealsFixture.quotaCalls++; return globalThis.dealsFixture.allow; };") };
  if (specifier === "@/lib/server") return { shortCircuit: true, url: moduleUrl("export const safeId = id => /^[a-f0-9-]{36}$/.test(id); export const sameOrigin = () => true; export const database = () => globalThis.dealsFixture.db; export const apiJson = (data,status=200) => Response.json(data,{status});") };
  if (specifier === "@/lib/outreach-access") return { shortCircuit: true, url: moduleUrl(`export { protectOutreachDraft } from ${JSON.stringify(new URL("../lib/outreach-preview.ts", import.meta.url).href)}; export const outreachAccess = async () => ({fullDraftAccess:true});`) };
  if (specifier === "@/lib/monitor") return { shortCircuit: true, url: new URL("../lib/monitor.ts", import.meta.url).href };
  if (specifier === "./shared" && context.parentURL.endsWith("/api/deals/route.ts")) return { shortCircuit: true, url: new URL("../app/api/deals/shared.ts", import.meta.url).href };
  return nextResolve(specifier, context);
} });
const { POST } = await import("../app/api/deals/route.ts");

test("resubmitting edited drafts updates only the owned row before consuming new-draft quota", async context => {
  const sql = new DatabaseSync(":memory:");
  context.after(() => { sql.close(); delete globalThis.dealsFixture; });
  sql.exec("CREATE TABLE auth_accounts(id TEXT PRIMARY KEY);");
  sql.exec(readFileSync(new URL("../drizzle/0036_creator_deals.sql", import.meta.url), "utf8"));
  const db = { prepare(query) { return { bind(...args) { return {
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  }; } }; } };
  const accountId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  sql.prepare("INSERT INTO auth_accounts VALUES (?)").run(accountId);
  globalThis.dealsFixture = { db, account: { id: accountId }, quotaCalls: 0, allow: true };
  const original = { platform: "tiktok", creatorHandle: "localcreator", business: "Local Gym", website: "https://localgym.example/", contactEmail: "hello@localgym.example", contactSourceUrl: "https://localgym.example/contact", pitch: "Hello, here is a specific paid video idea for your local gym." };
  const post = value => POST(new Request("https://abg.example/api/deals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) }));
  const first = await post(original);
  assert.equal(first.status, 201);
  const firstDeal = (await first.json()).deal;
  globalThis.dealsFixture.allow = false;
  const edited = { ...original, business: "Renamed Local Gym", contactEmail: "partnerships@localgym.example", contactSourceUrl: "https://localgym.example/partners", pitch: "Hello, this is the revised paid video proposal with the agreed target audience." };
  const retry = await post(edited);
  assert.equal(retry.status, 200);
  const updated = (await retry.json()).deal;
  assert.equal(updated.id, firstDeal.id);
  assert.equal(updated.pitch, edited.pitch);
  assert.equal(updated.contactEmail, edited.contactEmail);
  assert.equal(updated.contactSourceUrl, edited.contactSourceUrl);
  assert.equal(updated.business, edited.business);
  assert.equal(updated.status, "draft");
  assert.equal(globalThis.dealsFixture.quotaCalls, 1, "retry does not consume another new-draft attempt");
  assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM creator_deals").get().count, 1);
  globalThis.dealsFixture.account = { id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" };
  assert.equal((await post(edited)).status, 429, "another account cannot reuse or edit the existing draft");
  assert.equal(sql.prepare("SELECT account_id AS id, pitch FROM creator_deals").get().id, accountId);
  globalThis.dealsFixture.account = { id: accountId };
  assert.equal((await post({ ...edited, platform: "instagram" })).status, 429, "same handle on another platform is a separate new draft");
});
