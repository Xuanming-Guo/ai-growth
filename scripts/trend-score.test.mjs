import assert from "node:assert/strict";
import test from "node:test";
import { handRunScanSchema, median, nicheMatches, normalizeNiche, parseScanRows, scoreTrends, trendMove, trendScore } from "../lib/trend-score.ts";

test("a post is scored against its own creator's usual views", () => {
  assert.equal(trendScore(48_000, 6_000), 8);
  assert.equal(trendScore(3_000, 6_000), 0.5);
  assert.equal(trendScore(100, 0), 0);
  assert.equal(median([5, 1, 9]), 5);
  assert.equal(median([1, 2, 3, 10]), 3);
  assert.deepEqual([trendMove(1.5), trendMove(1.2), trendMove(0.7)], ["up", "flat", "down"]);
});

test("scored trends sort best first and drop unscoreable rows", () => {
  const base = { niche: "fashion", platform: "instagram", note: "", creator: "", source: "hand_run", observedAt: 1 };
  const scored = scoreTrends([
    { ...base, url: "a", format: "A", views: 1_000, creatorMedianViews: 1_000 },
    { ...base, url: "b", format: "B", views: 9_000, creatorMedianViews: 1_000 },
    { ...base, url: "c", format: "C", views: 0, creatorMedianViews: 1_000 },
  ]);
  assert.deepEqual(scored.map((item) => item.url), ["b", "a"]);
  assert.equal(scored[0].move, "up");
});

test("pasted rows accept commas, tabs, k/m counts and skip headers", () => {
  const { rows, errors } = parseScanRows([
    "url, format, views, usual, creator, note",
    "https://www.instagram.com/reel/ABC123xyz/, Get ready with me, 48k, 6.2k, @a, beat drop, then outfit",
    "https://www.youtube.com/shorts/abcdefghijk\tDay in my life\t1.2m\t300,000\t@b\t",
    "https://example.com/x, Nope, 10, 10",
    "https://www.instagram.com/reel/XYZ/, Bad, lots, 10",
  ].join("\n"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].views, 48_000);
  assert.equal(rows[0].creatorMedianViews, 6_200);
  assert.equal(rows[0].note, "beat drop, then outfit");
  assert.equal(rows[1].platform, "youtube");
  assert.equal(rows[1].creatorMedianViews, 300_000);
  assert.equal(errors.length, 2);
  assert.ok(handRunScanSchema.safeParse({ niche: "fashion", items: rows }).success);
});

test("free-text topics find their scanned niche", () => {
  assert.equal(normalizeNiche("  Fashion & Beauty!! "), "fashion & beauty");
  assert.ok(nicheMatches("gym", "student gym routines"));
  assert.ok(nicheMatches("fashion", "affordable fashion hauls"));
  assert.ok(!nicheMatches("fashion", "cooking on a budget"));
  assert.ok(nicheMatches("fashion", "going-out outfits on a budget"));
  assert.ok(nicheMatches("beauty", "everyday makeup for uni"));
  assert.ok(nicheMatches("fitness", "home workouts"));
  assert.ok(!nicheMatches("food", "going-out outfits"));
});
