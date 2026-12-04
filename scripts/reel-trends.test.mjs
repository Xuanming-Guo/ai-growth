import assert from "node:assert/strict";
import test from "node:test";
import { captionHook, cleanHandle, reelsToTrends } from "../lib/reel-trends.ts";

const now = Date.parse("2026-12-04T12:00:00Z");
const reel = (code, views, extra = {}) => ({ url: `https://www.instagram.com/reel/${code}/`, ownerUsername: "creator.one", videoPlayCount: views, likesCount: 100, commentsCount: 5, timestamp: "2026-11-30T10:00:00Z", caption: `Hook ${code}\n#fyp`, ...extra });

test("only reels well above the creator's own median are kept, with likes and comments", () => {
  const rows = reelsToTrends("fitness", [reel("a", 1000), reel("b", 1200), reel("c", 900), reel("d", 1100), reel("e", 1000), reel("f", 50_000)], now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].views, 50_000);
  assert.equal(rows[0].creatorMedianViews, 1050);
  assert.equal(rows[0].creator, "@creator.one");
  assert.equal(rows[0].format, "Hook f");
  assert.equal(rows[0].note, "100 likes · 5 comments");
  assert.equal(rows[0].source, "instagram_public");
});

test("creators with too few reels, and stale breakouts, are skipped", () => {
  assert.equal(reelsToTrends("x", [reel("a", 10), reel("b", 9_000)], now).length, 0);
  const old = [reel("a", 1000), reel("b", 1000), reel("c", 1000), reel("d", 1000), reel("e", 90_000, { timestamp: "2026-06-01T00:00:00Z" })];
  assert.equal(reelsToTrends("x", old, now).length, 0);
});

test("handles and caption hooks are cleaned", () => {
  assert.equal(cleanHandle("https://www.instagram.com/Some.Creator/?hl=en"), "some.creator");
  assert.equal(cleanHandle("@gym_girl"), "gym_girl");
  assert.equal(cleanHandle("not a handle!"), null);
  assert.equal(captionHook("#ad @brand\nThe 3am gym is different\nmore"), "The 3am gym is different");
});
