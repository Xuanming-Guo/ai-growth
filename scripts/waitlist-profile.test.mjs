import assert from "node:assert/strict";
import test from "node:test";
import { normalizeWaitlistProfile } from "../lib/waitlist-profile.ts";

test("optional social profile accepts handles and public profile links", () => {
  assert.equal(normalizeWaitlistProfile(undefined), null);
  assert.equal(normalizeWaitlistProfile("  "), null);
  assert.equal(normalizeWaitlistProfile(" creator.name "), "@creator.name");
  assert.equal(normalizeWaitlistProfile("@creator.name"), "@creator.name");
  assert.equal(normalizeWaitlistProfile("tiktok.com/@creator"), "https://tiktok.com/@creator");
  assert.equal(normalizeWaitlistProfile("https://www.instagram.com/creator/#reels"), "https://www.instagram.com/creator/");
});

test("optional social profile rejects malformed or unsafe values", () => {
  for (const value of [42, "https://localhost/creator", "http://instagram.com/creator", "https://user:pass@instagram.com/creator", "<script>", "@x", "x".repeat(301)]) {
    assert.equal(normalizeWaitlistProfile(value), undefined);
  }
});
