import { test } from "node:test";
import assert from "node:assert/strict";
import { businessFit, creatorTier } from "../lib/creator-match.ts";

test("routing uses usual measured views rather than the best post", () => {
  assert.equal(creatorTier(4999), "early");
  assert.equal(creatorTier(5000), "growing");
  assert.equal(creatorTier(50000), "established");
  assert.equal(creatorTier(null), "unknown");
});

test("small creators do not receive national brands in local outreach", () => {
  assert.equal(businessFit("early", "national").eligible, false);
  assert.equal(businessFit("early", "single_location").rank, 0);
  assert.equal(businessFit("growing", "regional").rank, 0);
  assert.equal(businessFit("established", "national").rank, 0);
  assert.match(businessFit("early", "unknown").label, /unverified/);
});
