import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const moduleUrl = text => `data:text/javascript,${encodeURIComponent(text)}`;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/server") return { shortCircuit: true, url: moduleUrl("export const database = () => globalThis.scanFixture.db; export const sameOrigin = () => true; export const session = () => ({id:'fixture',cookie:null}); export const apiJson = (data,status=200) => Response.json(data,{status});") };
  if (specifier === "@/lib/public-tiktok-edge") return { shortCircuit: true, url: moduleUrl("export const scanTikTokAtEdge = async handle => { globalThis.scanFixture.calls++; return globalThis.scanFixture.scan(handle); };") };
  if (["@/lib/agent", "@/lib/monitor", "@/lib/public-tiktok-history"].includes(specifier)) return { shortCircuit: true, url: new URL(`../lib/${specifier.split("/").pop()}.ts`, import.meta.url).href };
  return nextResolve(specifier, context);
} });
const { POST, GET } = await import("../app/api/agent/public-tiktok/route.ts");
const posts = [100, 300, 200].map((views, index) => ({ videoId: `765463167101000424${index}`, caption: `Post ${index}`, views, postedAt: 1796400000000 + index, mediaKind: "video" }));
function fixture(context) {
  const sql = new DatabaseSync(":memory:");
  context.after(() => { sql.close(); delete globalThis.scanFixture; });
  sql.exec("CREATE TABLE auth_attempts(key TEXT PRIMARY KEY, attempts INTEGER, window_started_at INTEGER);");
  for (const file of ["0032_public_tiktok_scan.sql", "0033_public_tiktok_history.sql"]) sql.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  const db = { prepare(query) { return { bind(...args) { return {
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  }; } }; }, async batch(statements) { return Promise.all(statements.map(statement => statement.run())); } };
  globalThis.scanFixture = { db, calls: 0, scan: async () => ({ posts, listingFinished: false }) };
  return sql;
}
const post = handle => POST(new Request("https://abg.example/api/agent/public-tiktok", { method: "POST", body: JSON.stringify({ handle }) }));
const get = handle => GET(new Request(`https://abg.example/api/agent/public-tiktok?handle=${handle}`));

test("fresh bounded snapshots become ready partial and cached reads spend no scan quota", async context => {
  const sql = fixture(context);
  const first = await post("fixture_creator");
  assert.equal(first.status, 200);
  assert.equal((await first.json()).historyStatus, "partial");
  const scan = await (await get("fixture_creator")).json();
  assert.equal(scan.status, "ready"); assert.equal(scan.historyStatus, "partial");
  assert.equal(scan.postCount, 3); assert.equal(scan.usualViews, 200);
  assert.equal(scan.best.views, 300); assert.equal(scan.listingFinished, false);
  const usage = sql.prepare("SELECT SUM(attempts) AS total FROM auth_attempts").get().total;
  assert.equal((await post("fixture_creator")).status, 200);
  assert.equal(globalThis.scanFixture.calls, 1);
  assert.equal(sql.prepare("SELECT SUM(attempts) AS total FROM auth_attempts").get().total, usage);
});

test("failed fresh scans and abandoned queued scans report terminal unavailable", async context => {
  const sql = fixture(context);
  context.mock.method(console, "warn", () => {});
  globalThis.scanFixture.scan = async () => { throw new Error("Fixture upstream unavailable"); };
  const failed = await post("fixture_creator");
  assert.equal(failed.status, 422);
  assert.equal((await failed.json()).status, "unavailable");
  assert.equal((await (await get("fixture_creator")).json()).historyStatus, "unavailable");
  sql.prepare("UPDATE public_tiktok_scans SET status = 'queued', requested_at = ?").run(Date.now() - 60_001);
  const abandoned = await (await get("fixture_creator")).json();
  assert.equal(abandoned.status, "unavailable"); assert.equal(abandoned.historyStatus, "unavailable");
});

test("a superseded scan cannot overwrite a newer generation or leak older post counts", async context => {
  const sql = fixture(context);
  let newerGeneration;
  globalThis.scanFixture.scan = async () => {
    newerGeneration = Date.now() + 1000;
    sql.prepare("UPDATE public_tiktok_scans SET status = 'queued', requested_at = ? WHERE handle = ?").run(newerGeneration, "fixture_creator");
    return { posts, listingFinished: true };
  };
  const superseded = await post("fixture_creator");
  assert.equal(superseded.status, 422);
  const row = sql.prepare("SELECT status, requested_at AS requestedAt FROM public_tiktok_scans").get();
  assert.equal(row.status, "queued"); assert.equal(row.requestedAt, newerGeneration);
  assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM public_tiktok_posts").get().count, 0);
  sql.prepare("INSERT INTO public_tiktok_posts(handle,video_id,caption,views,observed_at) VALUES ('fixture_creator','7654631671010004246','Old post',9999,?)").run(newerGeneration - 1000);
  const current = await (await get("fixture_creator")).json();
  assert.deepEqual(current.posts, []); assert.equal(current.usualViews, null);
});
