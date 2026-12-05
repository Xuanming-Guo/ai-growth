import assert from "node:assert/strict";
import test from "node:test";
import { dispatchPreparedVideo, dispatchPublicTikTokScan } from "../lib/github-actions-dispatch.ts";

test("render queue dispatches the separate render workflow and works without a token", async () => {
  assert.equal(await dispatchPreparedVideo(undefined, async () => { throw new Error("must not call"); }), false);
  assert.equal(await dispatchPreparedVideo("token", async (url) => {
    assert.equal(url, "https://api.github.com/repos/Xuanming-Guo/ai-growth/actions/workflows/prepared-video.yml/dispatches");
    return new Response(null, { status: 204 });
  }), true);
});

test("missing token leaves the queued scan for the schedule without calling GitHub", async () => {
  const unexpectedFetch = async () => { throw new Error("fetch should not run"); };
  assert.equal(await dispatchPublicTikTokScan(undefined, unexpectedFetch), false);
  assert.equal(await dispatchPublicTikTokScan("  ", unexpectedFetch), false);
});

test("dispatches only the fixed scanner workflow on main using a server token", async () => {
  let called = false;
  const sent = async (url, init) => {
    called = true;
    assert.equal(url, "https://api.github.com/repos/Xuanming-Guo/ai-growth/actions/workflows/tiktok-monitor.yml/dispatches");
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer test-token");
    assert.deepEqual(JSON.parse(init.body), { ref: "main" });
    assert.ok(init.signal instanceof AbortSignal);
    return new Response(null, { status: 204 });
  };
  assert.equal(await dispatchPublicTikTokScan(" test-token ", sent), true);
  assert.equal(called, true);
});

test("accepts GitHub's 200 and 204 dispatch responses", async () => {
  for (const status of [200, 204]) {
    assert.equal(await dispatchPublicTikTokScan("test-token", async () => new Response(null, { status })), true);
  }
  assert.equal(await dispatchPublicTikTokScan("test-token", async () => new Response(null, { status: 201 })), false);
});

test("a GitHub rejection or network failure cannot fail the stored queue", async () => {
  assert.equal(await dispatchPublicTikTokScan("test-token", async () => new Response(null, { status: 401 })), false);
  assert.equal(await dispatchPublicTikTokScan("test-token", async () => { throw new Error("network failed"); }), false);
});
