import assert from "node:assert/strict";
import test from "node:test";
import { canonicalScoutUrl, scoutSubmission } from "../lib/scout.ts";
import { writeLimits } from "../lib/request-policy.ts";

const observations = () => Array.from({ length: 10 }, (_, index) => ({
  ordinal: index + 1,
  note: `Post ${index + 1}: gym warm-up`,
  url: index === 0 ? "https://www.tiktok.com/@creator/video/7528463356143947030?is_from_webapp=1" : "",
  dwell: index === 0 ? "over_5s" : "under_2s",
  skipped: index !== 0,
  observedAt: 1_800_000_000_000 + index * 1000,
}));

test("ten consecutive participant observations pass and canonical URLs drop tracking", () => {
  const result = scoutSubmission.safeParse({ consent: true, platform: "tiktok", observations: observations() });
  assert.equal(result.success, true);
  assert.equal(canonicalScoutUrl("tiktok", observations()[0].url), "https://www.tiktok.com/@creator/video/7528463356143947030");
  assert.equal(canonicalScoutUrl("instagram", "https://www.instagram.com/reel/ABCdef12345/?igsh=abc"), "https://www.instagram.com/reel/ABCdef12345/");
  assert.equal(canonicalScoutUrl("youtube", "https://m.youtube.com/shorts/ABcdEF_1234?feature=share"), "https://www.youtube.com/shorts/ABcdEF_1234");
});

test("consent, consecutive order, complete denominator and platform URL are required", () => {
  const base = { consent: true, platform: "tiktok", observations: observations() };
  assert.equal(scoutSubmission.safeParse({ ...base, consent: false }).success, false);
  assert.equal(scoutSubmission.safeParse({ ...base, observations: base.observations.slice(0, 9) }).success, false);
  assert.equal(scoutSubmission.safeParse({ ...base, observations: base.observations.map((item, index) => index === 2 ? { ...item, ordinal: 4 } : item) }).success, false);
  assert.equal(scoutSubmission.safeParse({ ...base, observations: base.observations.map((item, index) => index === 2 ? { ...item, observedAt: 1 } : item) }).success, false);
  assert.equal(scoutSubmission.safeParse({ ...base, observations: base.observations.map((item, index) => index === 2 ? { ...item, url: "https://www.instagram.com/reel/ABCdef12345/" } : item) }).success, false);
  assert.equal(canonicalScoutUrl("tiktok", "https://www.tiktok.com.evil.example/@creator/video/7528463356143947030"), null);
  assert.equal(canonicalScoutUrl("tiktok", "http://www.tiktok.com/@creator/video/7528463356143947030"), null);
});

test("scout submissions have an IP limit in addition to the generic write limit", () => {
  const request = new Request("https://abg.example/api/scout", { method: "POST" });
  assert.deepEqual(writeLimits(request).map((limit) => limit.scope), ["write", "scout-hour"]);
});
