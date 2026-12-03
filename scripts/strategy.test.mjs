import assert from "node:assert/strict";
import test from "node:test";
import { compactStrategyOutput, parsePostUrl, starterStrategy, strategyInputSchema, strategyOutputSchema, weeklyTimingFor } from "../lib/strategy.ts";
import { writeLimits } from "../lib/request-policy.ts";

const input = {
  mode: "grow", platform: "instagram", audience: "Manchester students starting strength training", topic: "student gym routines", experience: "some", minutesPerWeek: 180,
  goal: "Get 20 conversations with beginners", postingWindow: "evening", timeZone: "Europe/London", pastPosts: [], referenceLinks: [],
};

test("post links are restricted to actual Instagram and YouTube post formats", () => {
  assert.equal(parsePostUrl("https://www.instagram.com/reel/C3abcdefgh/?igsh=tracking", "instagram")?.url, "https://www.instagram.com/reel/C3abcdefgh/");
  assert.equal(parsePostUrl("https://youtu.be/dQw4w9WgXcQ?t=12", "youtube")?.videoId, "dQw4w9WgXcQ");
  assert.equal(parsePostUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ", "youtube")?.url, "https://www.youtube.com/shorts/dQw4w9WgXcQ");
  for (const url of ["https://instagram.com.evil.test/reel/C3abcdefgh/", "http://www.instagram.com/reel/C3abcdefgh/", "https://www.instagram.com/profile", "https://www.youtube.com/watch?v=bad", "https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ"]) {
    assert.equal(parsePostUrl(url, url.includes("youtube") ? "youtube" : "instagram"), null, url);
  }
});

test("onboarding rejects fabricated metrics and malformed evidence", () => {
  assert.equal(strategyInputSchema.safeParse(input).success, true);
  assert.equal(strategyInputSchema.safeParse({ ...input, pastPosts: [{ url: "https://www.instagram.com/reel/C3abcdefgh/", note: "", views: -1, likes: null, shares: null }] }).success, false);
  assert.equal(strategyInputSchema.safeParse({ ...input, referenceLinks: [{ url: "https://attacker.example/reel/C3abcdefgh/", note: "nice hook" }] }).success, false);
  assert.equal(strategyInputSchema.safeParse({ ...input, pastPosts: Array(4).fill({ url: "https://www.instagram.com/reel/C3abcdefgh/", note: "", views: null, likes: null, shares: null }) }).success, false);
});

test("starter strategy is usable, labelled as a hypothesis, and fits output contract", () => {
  const result = starterStrategy(input);
  assert.equal(strategyOutputSchema.safeParse(result).success, true);
  assert.equal(result.briefs.length, 3);
  assert.equal(result.checklist.length, 7);
  assert.match(result.timing.reason, /experiment/i);
  assert.match(result.marketObservation, /No independently verified/i);
  assert.equal(result.weeklyTiming.length, 7);
  assert.equal(result.weeklyTiming.filter((slot) => slot.post).length, 2);
});

test("weekly posting chart accepts grounded slots and repairs old or invalid plans", () => {
  const result = starterStrategy(input);
  assert.deepEqual(weeklyTimingFor(result, input), result.weeklyTiming);
  assert.equal(weeklyTimingFor({ ...result, weeklyTiming: undefined }, input).filter((slot) => slot.post).length, 2);
  const invalid = { ...result, weeklyTiming: result.weeklyTiming.map((slot) => ({ ...slot, post: false, time: "" })) };
  assert.equal(weeklyTimingFor(invalid, input).filter((slot) => slot.post).length, 2);
});

test("long model copy is trimmed to usable field lengths before validation", () => {
  const result = starterStrategy(input);
  const modelCopy = { ...result, bio: "good idea ".repeat(30), briefs: result.briefs.map((brief) => ({ ...brief, format: "simple format ".repeat(20), distribution: "share this thoughtfully ".repeat(15) })) };
  const compact = compactStrategyOutput(modelCopy);
  assert.equal(strategyOutputSchema.safeParse(compact).success, true);
  assert.ok(compact.bio.length <= 180);
  assert.ok(compact.briefs[0].format.length <= 160);
});

test("strategy AI and video writes inherit dedicated limits", () => {
  assert.deepEqual(writeLimits(new Request("https://sendwise.test/api/strategy/plans", { method: "POST" })).map((item) => item.scope), ["write", "ai", "strategy-create"]);
  assert.deepEqual(writeLimits(new Request("https://sendwise.test/api/strategy/plans/123/videos", { method: "POST" })).map((item) => item.scope), ["write", "ai", "strategy-video"]);
});
