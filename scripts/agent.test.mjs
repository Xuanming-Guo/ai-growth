import assert from "node:assert/strict";
import test from "node:test";
import { hookOf, isPaidPost, nicheHashtags, repostQueue, sameContent, sponsorLeads, statsFor, tiktokFromLinks, youtubeFromLinks } from "../lib/agent.ts";

const now = Date.parse("2026-12-05T12:00:00Z");
const day = 86_400_000;
const post = (platform, views, caption, ageDays = 3) => ({ platform, url: `https://x/${platform}/${views}`, caption, views, likes: null, comments: null, postedAt: now - ageDays * day });

test("stats: usual is the median, breakouts are 2x or more", () => {
  const stats = statsFor("instagram", "gymmicky", [post("instagram", 1000, "a"), post("instagram", 1200, "b"), post("instagram", 900, "c"), post("instagram", 6000, "5am leg day\n#gym")]);
  assert.equal(stats.usualViews, 1100);
  assert.equal(stats.best.views, 6000);
  assert.equal(stats.breakouts.length, 1);
  assert.equal(statsFor("tiktok", "x", [post("tiktok", 5, "a")]), null);
});

test("repost queue: a TikTok breakout missing on Instagram comes first, old winners get a re-cut", () => {
  const all = [
    post("tiktok", 900, "random"), post("tiktok", 1000, "another"), post("tiktok", 1100, "third"),
    post("tiktok", 9000, "My 5am leg day routine nobody films\n#gym"),
    post("instagram", 800, "x"), post("instagram", 900, "y"), post("instagram", 1000, "z"),
    post("instagram", 5000, "What I eat after training on a student budget", 45),
  ];
  const stats = [statsFor("tiktok", "t", all), statsFor("instagram", "i", all)];
  const queue = repostQueue(stats, all, now);
  assert.equal(queue[0].kind, "cross_post");
  assert.equal(queue[0].to, "instagram");
  assert.match(queue[0].firstLine, /5am leg day/);
  // The old Instagram winner is missing on TikTok, so it's a repost, not also a re-cut.
  assert.ok(queue.some((idea) => idea.kind === "cross_post" && idea.from.views === 5000 && idea.to === "tiktok"));
  assert.ok(!queue.some((idea) => idea.kind === "recut" && idea.from.views === 5000));
  const igOnly = all.filter((post) => post.platform === "instagram");
  assert.ok(repostQueue([statsFor("instagram", "i", igOnly)], igOnly, now).some((idea) => idea.kind === "recut" && idea.from.views === 5000));
  // Already on both platforms: no cross-post suggestion.
  const both = [...all, post("instagram", 700, "My 5am leg day routine nobody films")];
  assert.ok(!repostQueue([statsFor("tiktok", "t", both), statsFor("instagram", "i", both)], both, now).some((idea) => idea.kind === "cross_post" && idea.to === "instagram" && idea.from.views === 9000));
});

test("niche, paid-post detection and sponsor leads come from real captions", () => {
  assert.deepEqual(nicheHashtags([post("tiktok", 1, "#gym #fyp #gymtok"), post("tiktok", 1, "#gym #protein"), post("instagram", 1, "#gym #viral")], 2), ["gym", "gymtok"]);
  assert.ok(isPaidPost("New flavour from @myprotein #ad"));
  assert.ok(isPaidPost("Paid partnership with @gymshark"));
  assert.ok(!isPaidPost("Love my @gymshark leggings"));
  const leads = sponsorLeads([
    { owner: "lifter1", caption: "Leg day fuel @myprotein #ad", url: "u1" },
    { owner: "lifter2", caption: "@myprotein @gymshark #gifted", url: "u2" },
    { owner: "lifter3", caption: "Just me training @gymshark", url: "u3" },
    { owner: "gymmicky", caption: "@myprotein #ad", url: "u4" },
  ], ["gymmicky"]);
  assert.equal(leads[0].brand, "myprotein");
  assert.deepEqual(leads[0].creators, ["lifter1", "lifter2"]);
  assert.equal(leads.find((lead) => lead.brand === "gymshark").paidPosts, 1);
});

test("finds a TikTok handle in bio text or links, and compares hooks loosely", () => {
  assert.equal(tiktokFromLinks(["https://www.tiktok.com/@gym.micky?lang=en"]), "gym.micky");
  assert.equal(tiktokFromLinks(["uni student | TT: @mickylifts"]), "mickylifts");
  assert.equal(tiktokFromLinks(["linktr.ee/micky"]), null);
  assert.equal(youtubeFromLinks(["https://www.youtube.com/@MickyLifts/shorts"]), "mickylifts");
  assert.equal(youtubeFromLinks(["YT: @gym-micky"]), "gym-micky");
  assert.equal(youtubeFromLinks(["no links here"]), null);
  assert.ok(sameContent("My 5am leg day routine", "my 5AM leg-day routine!!"));
  assert.ok(!sameContent("Leg day", "What I eat in a day"));
  assert.equal(hookOf("#ad @x\nBest protein oats\nmore"), "Best protein oats");
});
