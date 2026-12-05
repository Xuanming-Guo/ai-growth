import assert from "node:assert/strict";
import test from "node:test";
import { authorizedMonitorRun } from "../lib/github-monitor-identity.ts";

test("signed scanner and renderer tokens are limited to their named workers", async () => {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const publicKey = { ...await crypto.subtle.exportKey("jwk", pair.publicKey), kid: "test-key", alg: "RS256", use: "sig" };
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [publicKey] }), { status: 200 });
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "https://token.actions.githubusercontent.com", aud: "sendwise-tiktok-monitor",
    repository: "Xuanming-Guo/ai-growth", ref: "refs/heads/main", event_name: "push",
    runner_environment: "github-hosted", iat: now - 5, exp: now + 300 };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  async function request(workflow, override = {}) {
    const payload = { ...claims, workflow_ref: `Xuanming-Guo/ai-growth/.github/workflows/${workflow}@refs/heads/main`, ...override };
    const message = `${encode({ alg: "RS256", kid: "test-key" })}.${encode(payload)}`;
    const signature = Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(message))).toString("base64url");
    return new Request("https://abg.example/api/agent/prepared-video/worker", { headers: { authorization: `Bearer ${message}.${signature}` } });
  }
  const renderWorkflows = ["tiktok-monitor.yml", "prepared-video.yml"];
  try {
    assert.equal(await authorizedMonitorRun(await request("tiktok-monitor.yml")), true);
    assert.equal(await authorizedMonitorRun(await request("prepared-video.yml")), false);
    assert.equal(await authorizedMonitorRun(await request("prepared-video.yml"), renderWorkflows), true);
    assert.equal(await authorizedMonitorRun(await request("tiktok-monitor.yml"), renderWorkflows), true);
    assert.equal(await authorizedMonitorRun(await request("other.yml"), renderWorkflows), false);
    assert.equal(await authorizedMonitorRun(await request("prepared-video.yml", { ref: "refs/heads/dev" }), renderWorkflows), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
