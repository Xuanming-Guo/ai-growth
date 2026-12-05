import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMonitorInput, outreachDraft, safeBusinessWebsite, tiktokAccount, youtubeChannel } from "../lib/monitor.ts";

const valid = { enabled: true, niche: " Beginner Gym ", area: " Manchester ", platform: "instagram", instagramHandles: ["@Coach.One", "https://www.instagram.com/coach.one/"], youtubeChannels: ["@GymChannel"], tiktokHandles: ["@GymCoach", "https://www.tiktok.com/@gymcoach"] };

test("normalizes an opt-in watchlist and deduplicates handles", () => {
  assert.deepEqual(normalizeMonitorInput(valid), { enabled: true, niche: "beginner gym", area: "Manchester", platform: "instagram", instagramHandles: ["coach.one"], youtubeChannels: ["@GymChannel"], tiktokHandles: ["gymcoach"] });
});

test("rejects invalid watchlists and extra fields", () => {
  assert.equal(normalizeMonitorInput({ ...valid, instagramHandles: ["https://evil.example/creator"] }), null);
  assert.equal(normalizeMonitorInput({ ...valid, youtubeChannels: ["https://youtube.com/watch?v=abc"] }), null);
  assert.equal(normalizeMonitorInput({ ...valid, tiktokHandles: ["https://www.tiktok.com/@gymcoach/video/1234567890123456789"] }), null);
  assert.equal(normalizeMonitorInput({ ...valid, tiktokHandles: ["https://evil.example/@gymcoach"] }), null);
  assert.equal(normalizeMonitorInput({ ...valid, platform: "tiktok" }), null);
  assert.equal(normalizeMonitorInput({ ...valid, extra: "ignored?" }), null);
});

test("accepts only supported public channel references and safe websites", () => {
  assert.equal(tiktokAccount("https://www.tiktok.com/@GymCoach"), "gymcoach");
  assert.equal(tiktokAccount("@gymcoach"), "gymcoach");
  assert.equal(youtubeChannel("https://www.youtube.com/@GymChannel/videos"), "@GymChannel");
  assert.equal(youtubeChannel("https://evil.example/@GymChannel"), null);
  assert.equal(safeBusinessWebsite("https://example.com/about"), "https://example.com/about");
  assert.equal(safeBusinessWebsite("http://example.com"), null);
  assert.equal(safeBusinessWebsite("https://localhost"), null);
});

test("outreach is a reviewable draft with no fabricated claims", () => {
  const draft = outreachDraft("Local Gym", "fitness", "Manchester");
  assert.match(draft, /Local Gym/);
  assert.match(draft, /small, paid creator collaboration/);
  assert.doesNotMatch(draft, /followers|guarantee|already partnered/i);
});
