import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

globalThis.__researchTestEnv = { ANTHROPIC_API_KEY: "test-only-placeholder" };
let cacheWritesFail = false;
let cacheValue = null;
globalThis.__researchTestDb = {
  prepare(sql) {
    return { bind() { return this; },
      async first() { return sql.startsWith("SELECT") ? null : { attempts: 1 }; },
      async run() { if (cacheWritesFail) throw new Error("simulated cache outage"); return {}; },
    };
  },
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export const env = globalThis.__researchTestEnv", shortCircuit: true };
    if (specifier === "@/lib/server") return { url: "data:text/javascript,export const database = () => globalThis.__researchTestDb", shortCircuit: true };
    if (specifier.startsWith("@/lib/")) return { url: new URL(`../lib/${specifier.slice(6)}.ts`, import.meta.url).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { discoverLocalBusinesses } = await import("../lib/monitor-business.ts");
const researched = {
  stop_reason: "end_turn",
  content: [
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://shop.co.uk/about" }] },
    { type: "text", text: JSON.stringify({ leads: [{ name: "Local Shop", website: "https://shop.co.uk/",
      sourceUrl: "https://shop.co.uk/about", reason: "Independent clothing shop in Leeds", businessScope: "single_location" }] }) },
  ],
};

test("expired shared research deadline does not start additional network work", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    const result = await discoverLocalBusinesses("clothing", "Leeds", "", { deadlineMs: Date.now() - 1 });
    assert.equal(result.status, "unavailable");
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test("research aborts the active provider request when its budget expires", async () => {
  const original = globalThis.fetch;
  let aborted = false;
  globalThis.fetch = async (_url, options) => new Promise((_resolve, reject) => {
    // Keep Node alive while its unref'ed AbortSignal timer fires.
    const keepAlive = setTimeout(() => reject(new Error("test timeout")), 1_000);
    options.signal.addEventListener("abort", () => {
      aborted = true;
      clearTimeout(keepAlive);
      reject(options.signal.reason);
    }, { once: true });
  });
  try {
    const result = await discoverLocalBusinesses("clothing", "Leeds", "", { deadlineMs: Date.now() + 8_050 });
    assert.equal(result.status, "unavailable");
    assert.equal(aborted, true);
  } finally { globalThis.fetch = original; }
});

test("cited matches survive contact failures and a cache write outage", async () => {
  const original = globalThis.fetch;
  cacheWritesFail = true;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    if (url === "https://api.anthropic.com/v1/messages") return Response.json(researched);
    throw new Error("contact website unavailable");
  };
  try {
    const result = await discoverLocalBusinesses("clothing", "Leeds");
    assert.equal(result.status, "available");
    assert.equal(result.leads.length, 1);
    assert.equal(result.leads[0].name, "Local Shop");
    assert.equal(result.leads[0].contactEmail, undefined);
    assert.deepEqual(urls, ["https://api.anthropic.com/v1/messages", "https://shop.co.uk/"]);
  } finally { globalThis.fetch = original; cacheWritesFail = false; }
});

test("partially enriched research is cached rather than dropped", async () => {
  const originalFetch = globalThis.fetch;
  const originalDb = globalThis.__researchTestDb;
  globalThis.__researchTestDb = {
    prepare(sql) { return { bind(...values) { if (sql.startsWith("INSERT INTO strategy_research_cache")) cacheValue = JSON.parse(values[1]); return this; },
      async first() { return sql.startsWith("SELECT") ? null : { attempts: 1 }; }, async run() { return {}; } }; },
  };
  globalThis.fetch = async (url) => url === "https://api.anthropic.com/v1/messages"
    ? Response.json(researched) : new Response("No published contact", { headers: { "content-type": "text/html" } });
  try {
    const result = await discoverLocalBusinesses("clothing", "Leeds");
    assert.deepEqual(cacheValue, result.leads);
    assert.equal(cacheValue[0].contactEmail, undefined);
  } finally { globalThis.fetch = originalFetch; globalThis.__researchTestDb = originalDb; }
});
