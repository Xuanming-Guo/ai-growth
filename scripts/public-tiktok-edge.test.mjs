import assert from "node:assert/strict";
import test from "node:test";
import { parseTikTokList, profileSecUid, scanTikTokAtEdge } from "../lib/public-tiktok-edge.ts";

const uid = "MS4wLjABAAAA" + "A".repeat(64);
const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.user-detail": { userInfo: { user: { secUid: uid } } } } })}</script>`;
const item = (id, views) => ({ id, desc: "A real caption", createTime: "1796400000", stats: { playCount: String(views) } });

test("extracts only the expected profile identity and bounded post metrics", () => {
  assert.equal(profileSecUid(html), uid);
  assert.equal(profileSecUid("<script>not a TikTok profile</script>"), null);
  const result = parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 1270), { ...item("7654191775359307030", 850), imagePost: { images: [] } }, item("bad", -4)], hasMore: true, cursor: 1796480000000 });
  assert.equal(result.posts.length, 2);
  assert.deepEqual(result.posts.map((post) => [post.views, post.mediaKind]), [[1270, "video"], [850, "slideshow"]]);
  assert.equal(result.posts[0].postedAt, 1796400000000);
  assert.equal(result.hasMore, true);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)], hasMorePrevious: true, cursor: "1796470000000" }).hasMore, true);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)], hasMorePrevious: 1, cursor: 1796470000000 }).hasMore, true);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)], hasMore: 1, cursor: 1796470000000 }).hasMore, true);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)] }).hasMore, true);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)], hasMorePrevious: true }).cursor, 1796399999999);
  assert.equal(parseTikTokList({ statusCode: 0, itemList: [item("7654631671010004246", 10)], hasMorePrevious: false }).hasMore, false);
  assert.throws(() => parseTikTokList({ statusCode: 1, itemList: [] }), /unavailable/);
});

test("scans at most eight public listing pages and marks a partial snapshot", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (calls.length === 1) return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    const first = calls.length === 2;
    return Response.json({ statusCode: 0, itemList: first ? [item("7654631671010004246", 1270), item("7654191775359307030", 850), item("7652044869669539094", 400)] : [item(`764900000000000000${calls.length}`, 300)], hasMore: true, cursor: 1796470000000 - calls.length * 1000 });
  };
  try {
    const result = await scanTikTokAtEdge("mouse_house06");
    assert.equal(calls.length, 9);
    assert.equal(result.posts.length, 10);
    assert.equal(result.listingFinished, false);
  } finally { globalThis.fetch = original; }
});

test("repeated pages stop without claiming complete history", async (context) => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(html);
    return Response.json({ statusCode: 0, itemList: [item("7654631671010004246", 1270), item("7654191775359307030", 850), item("7652044869669539094", 400)], hasMore: true, cursor: 1796470000000 - calls * 1000 });
  });
  const result = await scanTikTokAtEdge("mouse_house06");
  assert.equal(calls, 3);
  assert.equal(result.posts.length, 3);
  assert.equal(result.listingFinished, false);
});

test("a listing is complete only when the upstream explicitly reaches its end", async (context) => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => {
    if (++calls === 1) return new Response(html);
    return Response.json({ statusCode: 0, itemList: [item("7654631671010004246", 1270), item("7654191775359307030", 850), item("7652044869669539094", 400)], hasMore: false });
  });
  assert.equal((await scanTikTokAtEdge("mouse_house06")).listingFinished, true);
  assert.equal(calls, 2);
});

test("rejects an unusable first page and keeps a useful first page if page two fails", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response(html);
    if (calls === 2) return Response.json({ statusCode: 0, itemList: [item("7654631671010004246", 1270), item("7654191775359307030", 850), item("7652044869669539094", 400)], hasMore: true, cursor: 1796470000000 });
    throw new Error("network blocked");
  };
  try { assert.equal((await scanTikTokAtEdge("mouse_house06")).posts.length, 3); }
  finally { globalThis.fetch = original; }
  globalThis.fetch = async () => new Response("blocked", { status: 403 });
  try { await assert.rejects(scanTikTokAtEdge("mouse_house06"), /HTTP 403/); }
  finally { globalThis.fetch = original; }
});
