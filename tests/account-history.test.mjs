import { test } from "node:test";
import assert from "node:assert/strict";
import { accountHistorySignals } from "../lib/account-history.ts";

test("whole listing summary retains usual reach and recurring topics without viral skew", () => {
  const posts = [
    { caption: "#gym #beginner First session", views: 100, postedAt: 1796400000000, analysisJson: "{}" },
    { caption: "#gym #beginner Second session", views: 200, postedAt: 1796300000000, analysisJson: null },
    { caption: "#gym Viral day", views: 300000, postedAt: 1796200000000, analysisJson: null },
  ];
  const summary = accountHistorySignals(posts);
  assert.equal(summary.accessiblePosts, 3);
  assert.equal(summary.medianViews, 200);
  assert.equal(summary.bestViews, 300000);
  assert.equal(summary.postsWithSampledVisuals, 1);
  assert.deepEqual(summary.repeatedHashtags[0], { tag: "gym", count: 3 });
});
