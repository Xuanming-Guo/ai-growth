import assert from "node:assert/strict";
import test from "node:test";
import { protectWrite, sameOriginRequest, withSecurityHeaders, writeLimits } from "../lib/request-policy.ts";

function fakeDatabase() {
  const rows = new Map();
  return {
    prepare() {
      return {
        bind(key, now, resetBefore) {
          return {
            async first() {
              const previous = rows.get(key);
              const row = previous && previous.windowStartedAt > resetBefore
                ? { attempts: previous.attempts + 1, windowStartedAt: previous.windowStartedAt }
                : { attempts: 1, windowStartedAt: now };
              rows.set(key, row);
              return row;
            },
          };
        },
      };
    },
  };
}

test("write policy rejects cross-site requests even without Origin", async () => {
  const request = new Request("https://sendwise.example/api/plan", { method: "POST", headers: { "sec-fetch-site": "cross-site" } });
  assert.equal(sameOriginRequest(request), false);
  assert.equal((await protectWrite(request, fakeDatabase()))?.status, 403);
  assert.equal(sameOriginRequest(new Request("https://sendwise.example/api/plan", { method: "POST", headers: { "sec-fetch-site": "same-site" } })), false);
});

test("AI and uploads have separate IP limits while reads are unrestricted", async () => {
  const db = fakeDatabase();
  const makeRequest = (ip) => new Request("https://sendwise.example/api/plan", { method: "POST", headers: { "cf-connecting-ip": ip, origin: "https://sendwise.example" } });
  assert.deepEqual(writeLimits(new Request("https://sendwise.example/api/plan")).map(({ scope }) => scope), []);
  for (let i = 0; i < 40; i++) assert.equal(await protectWrite(makeRequest("192.0.2.1"), db), null);
  const rejected = await protectWrite(makeRequest("192.0.2.1"), db);
  assert.equal(rejected?.status, 429);
  assert.ok(Number(rejected?.headers.get("retry-after")) > 0);
  assert.equal(await protectWrite(makeRequest("192.0.2.2"), db), null);
  assert.deepEqual(writeLimits(new Request("https://sendwise.example/api/projects", { method: "POST" })).map(({ scope }) => scope), ["write", "upload-minute", "upload-day"]);
});

test("security headers preserve the response and session cookie", async () => {
  const response = withSecurityHeaders(new Response("ok", { status: 201, headers: { "set-cookie": "sw_auth=abc; HttpOnly" } }));
  assert.equal(response.status, 201);
  assert.equal(await response.text(), "ok");
  assert.equal(response.headers.get("set-cookie"), "sw_auth=abc; HttpOnly");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("waitlist signup has its own hourly limit", async () => {
  const db = fakeDatabase();
  const url = "https://sendwise.example/api/interest";
  const makeRequest = () => new Request(url, { method: "POST", headers: { "cf-connecting-ip": "192.0.2.42", origin: "https://sendwise.example" } });
  assert.deepEqual(writeLimits(makeRequest()).map(({ scope }) => scope), ["write", "waitlist-hour"]);
  for (let i = 0; i < 120; i++) assert.equal(await protectWrite(makeRequest(), db), null);
  assert.equal((await protectWrite(makeRequest(), db))?.status, 429);
  assert.deepEqual(writeLimits(new Request(url)).map(({ scope }) => scope), []);
});

test("prepared video requests have a separate IP cap and AI cap", () => {
  const request = new Request("https://sendwise.example/api/agent/prepared-video", { method: "POST" });
  assert.deepEqual(writeLimits(request).map(({ scope }) => scope), ["write", "prepared-video-hour", "ai"]);
  assert.deepEqual(writeLimits(new Request(request.url)).map(({ scope }) => scope), []);
  const leads = new Request(`${request.url}/leads`, { method: "POST" });
  assert.deepEqual(writeLimits(leads).map(({ scope }) => scope), ["write", "prepared-leads-hour", "ai"]);
});
