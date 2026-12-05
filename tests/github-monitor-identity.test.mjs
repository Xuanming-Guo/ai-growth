import assert from "node:assert/strict";
import { test } from "node:test";
import { authorizedMonitorRun } from "../lib/github-monitor-identity.ts";

const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: "https://token.actions.githubusercontent.com",
  aud: "sendwise-tiktok-monitor",
  repository: "Xuanming-Guo/ai-growth",
  workflow_ref: "Xuanming-Guo/ai-growth/.github/workflows/tiktok-monitor.yml@refs/heads/main",
  ref: "refs/heads/main",
  event_name: "workflow_dispatch",
  runner_environment: "github-hosted",
  iat: now,
  exp: now + 300,
};
const pair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const publicJwk = { ...await crypto.subtle.exportKey("jwk", pair.publicKey), kid: "test-key", alg: "RS256", use: "sig" };
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ keys: [publicJwk] }));

function part(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
async function request(overrides = {}, signatureOverride) {
  const signingInput = `${part({ alg: "RS256", kid: "test-key" })}.${part({ ...claims, ...overrides })}`;
  const signature = signatureOverride || Buffer.from(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signingInput),
  )).toString("base64url");
  return new Request("https://sendwise.example/api/monitor/tiktok-discovery", {
    headers: { authorization: `Bearer ${signingInput}.${signature}` },
  });
}

test("accepts the signed token from the intended workflow", async () => {
  assert.equal(await authorizedMonitorRun(await request()), true);
});
test("rejects a different workflow and an expired run", async () => {
  assert.equal(await authorizedMonitorRun(await request({ workflow_ref: "Xuanming-Guo/ai-growth/.github/workflows/other.yml@refs/heads/main" })), false);
  assert.equal(await authorizedMonitorRun(await request({ exp: now - 1 })), false);
});
test("rejects a forged signature", async () => {
  assert.equal(await authorizedMonitorRun(await request({}, "AAAA")), false);
});
test("rejects requests without an identity token", async () => {
  assert.equal(await authorizedMonitorRun(new Request("https://sendwise.example/api/monitor/tiktok-discovery")), false);
});

process.on("exit", () => { globalThis.fetch = originalFetch; });
