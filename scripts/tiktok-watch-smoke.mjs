import assert from "node:assert/strict";

const base = "http://127.0.0.1:5179";
async function call(path, method = "GET", data, cookie = "", origin = base) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(base + path, { method, headers: { origin, ...(data === undefined ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
    const text = await response.text();
    let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 300) }; }
    if (response.status === 503 && body.raw?.includes("worker restarted mid-request") && attempt < 2) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { status: response.status, body, cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
  }
}

const password = crypto.randomUUID() + "Aa1!";
async function account() {
  const response = await call("/api/auth/register", "POST", { name: "TikTok QA", email: `tiktok-smoke-${crypto.randomUUID()}@example.com`, password });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.cookie;
}
const owner = await account();
const video = "https://www.tiktok.com/@gymshark/video/7711444829846179094";
assert.equal((await call("/api/monitor/tiktok", "GET")).status, 401);
assert.equal((await call("/api/monitor/tiktok", "POST", { url: video, views: 123 }, owner)).status, 409);
const enabled = await call("/api/monitor", "PUT", { enabled: true, niche: "gym", area: "Manchester", platform: "instagram", instagramHandles: [], youtubeChannels: [] }, owner);
assert.equal(enabled.status, 200, JSON.stringify(enabled.body));
assert.equal((await call("/api/monitor/tiktok", "POST", { url: video, views: 123 }, owner, "https://evil.example")).status, 403);
assert.equal((await call("/api/monitor/tiktok", "POST", { url: "https://evil.example/video/123", views: 123 }, owner)).status, 400);
assert.equal((await call("/api/monitor/tiktok", "POST", { url: video, views: -1 }, owner)).status, 400);
const saved = await call("/api/monitor/tiktok", "POST", { url: video, views: 123, note: "quick hook" }, owner);
assert.equal(saved.status, 201, JSON.stringify(saved.body));
assert.equal(saved.body.source, "manual");
const log = await call("/api/monitor/tiktok", "GET", undefined, owner);
assert.equal(log.status, 200, JSON.stringify(log.body));
assert.equal(log.body.videos[0].readings[0].views, 123);
assert.equal(log.body.videos[0].readings[0].source, "manual");
const other = await account();
assert.deepEqual((await call("/api/monitor/tiktok", "GET", undefined, other)).body.videos, []);
assert.equal((await call("/api/monitor/tiktok", "DELETE", { id: log.body.videos[0].id }, other)).status, 404);
assert.equal((await call("/api/monitor/tiktok", "DELETE", { id: log.body.videos[0].id }, owner)).status, 200);
assert.deepEqual((await call("/api/monitor/tiktok", "GET", undefined, owner)).body.videos, []);
const browser = await call("/api/monitor/tiktok", "POST", { url: video, views: 33470, sourceHint: "browser-tikwm" }, owner);
assert.equal(browser.status, 201, JSON.stringify(browser.body));
assert.equal(browser.body.source, "browser-tikwm");
const browserLog = await call("/api/monitor/tiktok", "GET", undefined, owner);
assert.equal(browserLog.body.videos[0].readings[0].source, "browser-tikwm");
assert.equal((await call("/api/monitor/tiktok", "DELETE", { id: browserLog.body.videos[0].id }, owner)).status, 200);
console.log("TikTok local smoke passed: authentication, opt-in, URL and count validation, origin, save, source, ownership, delete.");

const live = await call("/api/monitor/tiktok", "POST", { url: video, lookup: true }, owner);
console.log("TikWM lookup status:", live.status, live.status === 201 ? { views: live.body.views, source: live.body.source } : live.body);
