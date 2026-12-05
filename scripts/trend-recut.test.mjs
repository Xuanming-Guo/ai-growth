import assert from "node:assert/strict";
import test from "node:test";
import { parseTrends } from "../lib/trend-research-wire.ts";
import { nicheFromCaptions, validRecut } from "../lib/recut-plan.ts";

const trends = [
  { name: "Creep progress", format: "then and now montage", line: "far from my goal but", sound: "Creep", seen: "2026-11-30", sourceUrl: "https://www.tiktok.com/discover/creep", brandSafe: true },
  { name: "Scandal memes", format: "x", line: "", sound: "", seen: "2026-11-14", sourceUrl: "https://news.example/scandal", brandSafe: false },
];

test("trends are kept only when their source was cited by the search", () => {
  const content = [{ type: "text", text: JSON.stringify({ trends: [
    { name: "Creep progress", format: "montage", line: "far from my goal", sound: "Creep", seen: "2026-11-30", sourceUrl: "https://www.tiktok.com/discover/creep", brandSafe: true },
    { name: "Made up", format: "x", sourceUrl: "https://not-cited.example/", brandSafe: true },
  ] }), citations: [{ type: "web_search_result_location", url: "https://www.tiktok.com/discover/creep" }] }];
  const parsed = parseTrends(content);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, "Creep progress");
  assert.deepEqual(parseTrends([{ type: "text", text: "no json" }]), []);
});

test("a recut uses only inspected posts, puts then before now, and refuses unsafe trends", () => {
  const inspected = new Set(["111111111111", "222222222222"]);
  const plan = validRecut({ trendSourceUrl: trends[0].sourceUrl, before: "far from my goal but", after: "better than where i started", sound: "", caption: "", thenLabel: "", nowLabel: "", why: "",
    shots: [{ videoId: "222222222222", pick: "last", seconds: 3, era: "now", speed: "slow" }, { videoId: "999999999999", pick: "first", seconds: 1, era: "then", speed: "normal" },
      { videoId: "111111111111", pick: "middle", seconds: 9, era: "then", speed: "normal" }] }, inspected, trends);
  assert.ok(plan);
  assert.deepEqual(plan.shots.map((shot) => shot.era), ["then", "now"]);
  assert.equal(plan.shots[0].seconds, 4.5); // clamped
  assert.equal(plan.sound, "Creep");
  assert.equal(validRecut({ trendSourceUrl: trends[1].sourceUrl, after: "x", shots: [] }, inspected, trends), null);
});

test("the niche comes from the creator's own hashtags", () => {
  assert.equal(nicheFromCaptions(["#06 #gym #fyp", "Larp #06 #gym #fyp #motivation", "#gym #motivation"]), "gym motivation");
});
