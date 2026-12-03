import assert from "node:assert/strict";
import test from "node:test";
import { describeShareChange, describeViewChange, selectReportedPatterns, selectVerifiedPatterns, starterOutcomeAnalysis } from "../lib/learning.ts";
import { followupStoryboard, starterStoryboard, storyboardSchema } from "../lib/storyboard.ts";

function verifiedRow(goal, views, shares, hook, skipRate) {
  return {
    goal,
    storyboard: JSON.stringify({ ...starterStoryboard(goal), hook }),
    insights: JSON.stringify({ views, shares, skipRate }),
  };
}

function reportedRow(goal, views, shares, email, hook = "A private hook") {
  return { goal, views, shares, email, storyboard: JSON.stringify({ ...starterStoryboard(goal), hook }) };
}

test("the next gym prompt learns from similar verified Reels, including their hooks", () => {
  const rows = [
    verifiedRow("My food recipe", 1000, 200, "A cooking hook"),
    verifiedRow("My fitness routine", 1000, 30, "A fitness hook"),
    verifiedRow("My gym routine", 2000, 40, "Another gym hook"),
  ];
  const examples = selectVerifiedPatterns("I want to grow a gym account", rows);
  assert.deepEqual(examples.map((example) => example.hook), ["A fitness hook", "Another gym hook"]);
  assert.equal(examples[0].shareRate, 0.03);
  assert.equal(JSON.stringify(examples).includes("My fitness routine"), false);
});

test("weak or malformed outcomes do not enter the learning prompt", () => {
  const rows = [
    verifiedRow("My gym routine", 499, 40, "Too few views"),
    verifiedRow("My gym routine", 1000, 9, "Too few shares"),
    { goal: "gym", storyboard: "broken", insights: JSON.stringify({ views: 1000, shares: 100 }) },
  ];
  assert.deepEqual(selectVerifiedPatterns("gym account", rows), []);
  assert.deepEqual(selectVerifiedPatterns("an unrelated ceramics account", [verifiedRow("My gym routine", 1000, 40, "Gym hook")]), []);
});

test("verified examples carry an available estimated skip rate into future prompts", () => {
  const examples = selectVerifiedPatterns("gym account", [
    verifiedRow("gym workout", 1200, 30, "Test hook", 53.2),
    verifiedRow("fitness routine", 1000, 20, "Other hook", 110),
  ]);
  assert.equal(examples[0].skipRate, 53.2);
  assert.equal(examples[1].skipRate, null);
});

test("reported format hints require three entered emails and omit identifiers and hooks", () => {
  const rows = [
    reportedRow("gym bench routine", 1000, 30, "a@example.test", "Do not repeat this hook"),
    reportedRow("gym squat routine", 1000, 40, "A@EXAMPLE.TEST"),
    reportedRow("fitness workout", 800, 20, "b@example.test"),
    reportedRow("gym lifting", 1200, 15, "c@example.test"),
    reportedRow("food recipe", 1000, 200, "d@example.test"),
  ];
  const patterns = selectReportedPatterns("I want to grow a gym account", rows);
  assert.equal(patterns.length, 3);
  assert.equal(patterns[0].reportedShareRate, .04);
  assert.equal(patterns[0].shots.length, 3);
  assert.equal(JSON.stringify(patterns).includes("example.test"), false);
  assert.equal(JSON.stringify(patterns).includes("Do not repeat this hook"), false);
  assert.deepEqual(selectReportedPatterns("gym account", rows.slice(0, 3)), []);
});

test("small, inconsistent, and irrelevant creator reports do not guide the next prompt", () => {
  const rows = [
    reportedRow("gym workout", 499, 100, "a@example.test"),
    reportedRow("gym workout", 1000, 9, "b@example.test"),
    reportedRow("gym workout", 100000, 10, "c@example.test"),
    reportedRow("gym workout", 600, 700, "d@example.test"),
    reportedRow("food recipe", 1000, 100, "e@example.test"),
    { ...reportedRow("gym workout", 1000, 100, "f@example.test"), storyboard: "bad JSON" },
  ];
  assert.deepEqual(selectReportedPatterns("gym account", rows), []);
});

test("view changes are labelled by source and never compare different sources", () => {
  assert.match(describeViewChange([
    { source: "creator_reported", views: 654, observedAt: 2 },
    { source: "creator_reported", views: 321, observedAt: 1 },
  ]), /creator-reported view count rose by 333/);
  assert.match(describeViewChange([
    { source: "meta", views: 90, observedAt: 3 },
    { source: "meta", views: 100, observedAt: 2 },
  ]), /verified view count was revised down by 10/);
  assert.equal(describeViewChange([
    { source: "meta", views: 654, observedAt: 2 },
    { source: "creator_reported", views: 321, observedAt: 1 },
  ]), null);
  assert.equal(describeViewChange([{ source: "meta", views: 100, observedAt: 1 }]), null);
});

test("share changes are labelled and can be tracked without a view change", () => {
  assert.match(describeShareChange([
    { source: "creator_reported", views: 654, shares: 20, observedAt: 2 },
    { source: "creator_reported", views: 654, shares: 12, observedAt: 1 },
  ]), /creator-reported share count rose by 8/);
  assert.equal(describeShareChange([
    { source: "meta", views: 654, shares: 20, observedAt: 2 },
    { source: "creator_reported", views: 654, shares: 12, observedAt: 1 },
  ]), null);
});

test("starter outcome advice refers to the actual shots and labels unverified counts", () => {
  const storyboard = starterStoryboard("show me wedging clay, throwing a bowl, and glazing it");
  const analysis = starterOutcomeAnalysis({ storyboard, views: 120, shares: 4, source: "creator_reported" });
  assert.match(analysis.observation, /120 creator-reported views and 4 creator-reported shares/);
  assert.match(analysis.hypothesis, new RegExp(storyboard.shots[0].label, "i"));
  assert.match(analysis.nextTest, new RegExp(storyboard.shots[1].label, "i"));
  assert.match(analysis.nextTest, new RegExp(storyboard.shots[2].label, "i"));
  assert.match(analysis.hypothesis, /cannot show whether it helped/);
});

test("verified counts and history stay distinct, and the analysis stays within its schema limit", () => {
  const storyboard = starterStoryboard("gym workout routine");
  storyboard.hook = "H".repeat(90);
  storyboard.shots.forEach((shot, index) => { shot.label = `${index}`.repeat(48); });
  const analysis = starterOutcomeAnalysis({ storyboard, views: 1_000_000_000, shares: null, source: "meta", change: "X".repeat(400) });
  assert.match(analysis.observation, /Instagram-verified views/);
  assert.doesNotMatch(analysis.observation, /shares/);
  assert.doesNotMatch(analysis.observation, /XXX/);
  assert.ok(Object.values(analysis).every((text) => text.length <= 300));
});

test("estimated Instagram skip rate is labelled as a first-three-second observation", () => {
  const storyboard = starterStoryboard("gym workout routine");
  const analysis = starterOutcomeAnalysis({ storyboard, views: 1200, shares: 30, source: "meta", skipRate: 53.2 });
  assert.match(analysis.observation, /Instagram estimates 53.2% of initial views skipped in the first 3 seconds/);
  assert.doesNotMatch(analysis.observation, /swipe-away time|caused/);
  assert.equal(analysis.observation.length <= 300, true);
});

test("a keyless follow-up changes only the first visual while keeping the comparison stable", () => {
  const original = starterStoryboard("gym workout routine");
  const next = followupStoryboard(original);
  assert.equal(next.hook, original.hook);
  assert.equal(next.caption, original.caption);
  assert.deepEqual(next.shots.slice(1), original.shots.slice(1));
  assert.notEqual(next.shots[0].instruction, original.shots[0].instruction);
  assert.equal(storyboardSchema.safeParse(next).success, true);
  assert.notEqual(followupStoryboard(next).shots[0].instruction, next.shots[0].instruction);
});
