import assert from "node:assert/strict";
import test from "node:test";
import { publicLeaderboardReel } from "../lib/public-leaderboard.ts";

test("public leaderboard omits private creator inputs even if the database row has them", () => {
  const reel = publicLeaderboardReel({
    id: "reel-1", name: "Alex", title: "Gym routine", instagramUrl: "https://www.instagram.com/reel/example/",
    hasThumbnail: 1, viewCount: 120, metricSource: "creator_reported", publishedAt: 123,
    goal: "Private free-form idea", email: "private@example.test", caption: "Private caption", editJson: "private recipe",
  });
  assert.deepEqual(reel, {
    id: "reel-1", name: "Alex", title: "Gym routine", instagramUrl: "https://www.instagram.com/reel/example/",
    hasThumbnail: 1, viewCount: 120, metricSource: "creator_reported", publishedAt: 123,
  });
});
