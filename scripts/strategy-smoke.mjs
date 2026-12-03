// Integration check against a local built Worker. Do not point this at production.
import assert from "node:assert/strict";

const base = process.env.SENDWISE_TEST_URL || "http://127.0.0.1:5179";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw new Error("Strategy smoke test only runs against localhost.");
const suffix = crypto.randomUUID().slice(0, 8);
const testIp = `192.0.2.${1 + Math.floor(Math.random() * 240)}`;
const request = async (path, options = {}, cookie = "") => {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`${base}${path}`, { ...options, headers: { ...(options.headers || {}), "cf-connecting-ip": testIp, ...(cookie ? { cookie } : {}) } });
    if (response.status !== 503) return response;
    const text = await response.text();
    if (!text.startsWith("Your worker restarted mid-request.")) return new Response(text, { status: response.status, headers: response.headers });
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Local worker kept restarting during ${path}.`);
};
const post = (path, body, cookie) => request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, cookie);
const read = async (response) => { const text = await response.text(); let body; try { body = JSON.parse(text); } catch { body = text; } return { status: response.status, body }; };
const makeAccount = async (name) => {
  const response = await post("/api/auth/register", { name, email: `${name.toLowerCase()}-${suffix}@example.test`, password: `LocalTest!${suffix}1234` });
  assert.equal(response.status, 201, await response.text());
  return response.headers.get("set-cookie")?.split(";")[0] || "";
};
const input = (mode, pastPosts = []) => ({ mode, platform: "instagram", audience: "Manchester students starting strength training", topic: "student gym routines", experience: "some", minutesPerWeek: 180, goal: "Get 20 conversations with beginners", postingWindow: "evening", timeZone: "Europe/London", pastPosts, referenceLinks: [] });

for (const path of ["/", "/growth?mode=launch", "/studio"]) { const response = await request(path); assert.equal(response.status, 200); await response.text(); }
assert.equal((await read(await request("/api/strategy/plans"))).status, 401);
const alice = await makeAccount("Alice"), bob = await makeAccount("Bob");
const launch = await read(await post("/api/strategy/plans", input("launch"), alice));
assert.equal(launch.status, 201, JSON.stringify(launch.body));
const grow = await read(await post("/api/strategy/plans", input("grow", [{ url: "https://www.instagram.com/reel/C3abcdefgh/", note: "People asked for a beginner version", views: 120, likes: 9, shares: 2 }]), alice));
assert.equal(grow.status, 201, JSON.stringify(grow.body));
const detail = await read(await request(`/api/strategy/plans/${grow.body.id}`, {}, alice));
assert.equal(detail.status, 200);
assert.equal(detail.body.plan.output.briefs.length, 3);
assert.equal(detail.body.plan.posts.length, 1);
assert.equal(detail.body.plan.posts[0].readings[0].source, "self_reported");
assert.equal((await read(await request(`/api/strategy/plans/${grow.body.id}`, {}, bob))).status, 404);
assert.equal((await read(await post(`/api/strategy/plans/${grow.body.id}/actions`, { actionKey: "day-1", done: true }, bob))).status, 404);
const invalidMode = await read(await post("/api/strategy/plans", { ...input("grow"), mode: "bad" }, alice));
assert.equal(invalidMode.status, 400);
const invalidPlan = await read(await post("/api/strategy/plans", input("grow", [{ url: "https://attacker.example/reel/C3abcdefgh/", note: "", views: null, likes: null, shares: null }]), alice));
assert.equal(invalidPlan.status, 400, JSON.stringify(invalidPlan.body));
assert.equal((await read(await post(`/api/strategy/plans/${grow.body.id}/actions`, { actionKey: "day-1", done: true }, alice))).status, 200);
const invalidPost = await read(await post(`/api/strategy/plans/${grow.body.id}/posts`, { url: "https://www.instagram.com/profile", briefIndex: 0, publishedAt: Date.now() }, alice));
assert.equal(invalidPost.status, 400);
const added = await read(await post(`/api/strategy/plans/${grow.body.id}/posts`, { url: "https://www.instagram.com/reel/C4abcdefgh/", briefIndex: 0, publishedAt: Date.now() }, alice));
assert.equal(added.status, 201, JSON.stringify(added.body));
assert.equal((await read(await post(`/api/strategy/plans/${grow.body.id}/posts`, { url: "https://www.instagram.com/reel/C4abcdefgh/", briefIndex: 0, publishedAt: Date.now() }, alice))).body.duplicate, true);
assert.equal((await read(await post(`/api/strategy/posts/${added.body.id}/metrics`, { views: -1, likes: null, comments: null, shares: null, observedAt: Date.now() }, alice))).status, 400);
assert.equal((await read(await post(`/api/strategy/posts/${added.body.id}/metrics`, { views: 300, likes: 20, comments: null, shares: null, observedAt: Date.now() }, bob))).status, 404);
assert.equal((await read(await post(`/api/strategy/posts/${added.body.id}/metrics`, { views: 300, likes: 20, comments: null, shares: null, observedAt: Date.now() }, alice))).status, 201);
const after = await read(await request(`/api/strategy/plans/${grow.body.id}`, {}, alice));
assert.equal(after.body.plan.actions.length, 1);
assert.equal(after.body.plan.posts.filter((item) => item.kind === "published").length, 1);
assert.equal(after.body.plan.posts.find((item) => item.id === added.body.id).readings[0].views, 300);
assert.equal((await read(await request("/api/traction"))).status, 200);
assert.equal((await read(await post(`/api/strategy/plans/${grow.body.id}/revise`, {}, alice))).status, 503); // Local preview has no Claude key.
console.log("Strategy smoke passed: both onboarding paths, owned plans, links, metrics, actions, invalid input, and existing routes.");
