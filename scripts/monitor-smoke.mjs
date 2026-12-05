import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:5179";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error("Smoke test only runs against a local server.");

async function call(path, method = "GET", data, cookie = "", origin = base) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(base + path, { method, headers: { origin, ...(data === undefined ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
    const text = await response.text();
    let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
    if (response.status === 503 && body.raw?.includes("worker restarted mid-request") && attempt < 2) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
    await new Promise((resolve) => setTimeout(resolve, 120));
    return { status: response.status, body, cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
  }
}

const password = crypto.randomUUID() + "aA1!";
async function account() {
  const result = await call("/api/auth/register", "POST", { name: "Monitor QA", email: `monitor-smoke-${crypto.randomUUID()}@example.com`, password });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.ok(result.cookie.startsWith("sw_auth="));
  return result.cookie;
}

const owner = await account();
assert.equal((await call("/api/monitor", "GET", undefined, owner)).body.settings, null);
const settings = { enabled: true, niche: "beginner gym", area: "Manchester", platform: "instagram", instagramHandles: ["@coach.example"], youtubeChannels: [] };
assert.equal((await call("/api/monitor", "PUT", { ...settings, instagramHandles: ["bad/url"] }, owner)).status, 400);
assert.equal((await call("/api/monitor", "PUT", settings, owner, "https://evil.example")).status, 403);
const save = await call("/api/monitor", "PUT", settings, owner);
assert.equal(save.status, 200, JSON.stringify(save.body));
const saved = await call("/api/monitor", "GET", undefined, owner);
assert.equal(saved.status, 200);
assert.equal(saved.body.settings.niche, "beginner gym");
assert.deepEqual(saved.body.settings.instagramHandles, ["coach.example"]);

const refreshed = await call("/api/monitor/refresh", "POST", {}, owner);
assert.equal(refreshed.status, 200, JSON.stringify(refreshed.body));
assert.equal((await call("/api/monitor/refresh", "POST", {}, owner)).status, 429);

const draft = await call("/api/monitor/outreach", "POST", { business: "Local Gym", website: "https://example.com" }, owner);
assert.equal(draft.status, 201, JSON.stringify(draft.body));
const other = await account();
assert.equal((await call("/api/monitor/outreach", "PATCH", { id: draft.body.id, status: "sent" }, other)).status, 404);
assert.equal((await call("/api/monitor", "GET", undefined, other)).body.outreach.length, 0);
assert.equal((await call("/api/monitor/outreach", "PATCH", { id: draft.body.id, status: "sent" }, owner)).status, 200);
assert.equal((await call("/api/monitor/outreach", "PATCH", { id: draft.body.id, status: "replied" }, owner)).status, 200);
const final = await call("/api/monitor", "GET", undefined, owner);
assert.equal(final.body.outreach[0].status, "replied");
console.log("Monitoring local smoke passed: authentication, validation, origin, save, refresh limit, outreach, ownership, status.");
