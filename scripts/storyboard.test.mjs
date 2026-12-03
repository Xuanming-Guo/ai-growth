import assert from "node:assert/strict";
import test from "node:test";
import { applyTrimOverrides, editSchema, followupStoryboard, starterEdit, starterStoryboard, storyboardSchema, validEdit, withOpeningHook } from "../lib/storyboard.ts";

test("a gym creator gets named slots for the actions they described", () => {
  const plan = starterStoryboard("I want to grow a gym account showing squats, bench press and drinking water");
  assert.deepEqual(plan.shots.map((shot) => shot.label), ["Squat", "Bench press", "Water break"]);
  assert.doesNotThrow(() => storyboardSchema.parse(plan));
});

test("starter plans follow the creator's niche when AI is unavailable", () => {
  const examples = [
    ["Show my pasta recipe", ["Ingredients", "Key cooking step", "Finished food"]],
    ["Show my university revision routine", ["Study setup", "Focus moment", "What changed"]],
    ["Show my outfit and style choices", ["First look", "Favorite detail", "Final reveal"]],
    ["Show my weekend travel trip", ["Arriving", "One detail", "Favorite moment"]],
    ["Show what happens in my small business", ["The starting task", "Your process", "Visible result"]],
  ];
  for (const [goal, labels] of examples) {
    const plan = starterStoryboard(goal);
    assert.deepEqual(plan.shots.map((shot) => shot.label), labels);
    assert.doesNotThrow(() => storyboardSchema.parse(plan));
  }
});

test("an unknown niche still has an editable, valid three-shot plan", () => {
  const plan = starterStoryboard("Show my collection of handmade ceramics");
  assert.equal(plan.shots.length, 3);
  assert.doesNotThrow(() => storyboardSchema.parse(plan));
});

test("a non-fitness creator's three named actions become matching upload slots", () => {
  const plan = starterStoryboard("I want to grow a ceramics account. Show my process: wedging clay, throwing a bowl, and glazing it.");
  assert.deepEqual(plan.shots.map((shot) => shot.label), ["Wedging clay", "Throwing a bowl", "Glazing it"]);
  assert.doesNotThrow(() => storyboardSchema.parse(plan));
});

test("natural descriptions of three actions also become upload slots", () => {
  const examples = [
    ["I make pottery reels where I wedge clay, throw a bowl, and glaze it.", ["Wedge clay", "Throw a bowl", "Glaze it"]],
    ["I run a craft account with me doing embroidery, painting, and packaging orders.", ["Embroidery", "Painting", "Packaging orders"]],
  ];
  for (const [goal, labels] of examples) {
    const plan = starterStoryboard(goal);
    assert.deepEqual(plan.shots.map((shot) => shot.label), labels);
    assert.doesNotThrow(() => storyboardSchema.parse(plan));
  }
});

test("specific gym actions outside the starter library still get matching slots", () => {
  const plan = starterStoryboard("I want to grow a gym account by showing yoga, stretching, and meal prep.");
  assert.deepEqual(plan.shots.map((shot) => shot.label), ["Yoga", "Stretching", "Meal prep"]);
  assert.doesNotThrow(() => storyboardSchema.parse(plan));
});

test("ambiguous descriptions keep the established niche plan", () => {
  const plan = starterStoryboard("I want to grow a food account and show better recipes for friends and family");
  assert.deepEqual(plan.shots.map((shot) => shot.label), ["Ingredients", "Key cooking step", "Finished food"]);
});

test("the creator's edited opening line is displayed on the first cut", () => {
  const plan = starterStoryboard("Show bench, squat and water in my gym routine");
  plan.hook = "The one gym habit I kept after a year of stopping and restarting";
  const edit = starterEdit(plan, [5, 5, 5]);
  assert.equal(edit.cuts[0].overlay, plan.hook);
  assert.equal(edit.cuts[1].overlay, plan.shots[1].overlay);
  assert.doesNotThrow(() => editSchema.parse(edit));
  assert.equal(validEdit(edit, [5, 5, 5]), true);
  const reordered = withOpeningHook({ cuts: [{ ...edit.cuts[2], overlay: "AI opening" }, { ...edit.cuts[0], overlay: "AI second" }, { ...edit.cuts[1], overlay: "AI third" }] }, plan.hook);
  assert.equal(reordered.cuts[0].sourceIndex, 2);
  assert.equal(reordered.cuts[0].overlay, plan.hook);
  assert.equal(reordered.cuts[1].overlay, "AI second");
});

test("the creator can choose where each uploaded clip begins", () => {
  const plan = starterStoryboard("Show bench, squat and water in my gym routine");
  const durations = [12, 10, 8];
  const edit = starterEdit(plan, durations, [3.5, 1.2, 0]);
  assert.deepEqual(edit.cuts.map((cut) => cut.start), [3.5, 1.2, 0]);
  assert.equal(edit.cuts[0].end, 7.5);
  assert.equal(validEdit(edit, durations), true);
  const aiEdit = { cuts: [
    { sourceIndex: 2, start: 2, end: 5, overlay: "First" },
    { sourceIndex: 0, start: 1, end: 5, overlay: "Second" },
    { sourceIndex: 1, start: 0, end: 4, overlay: "Third" },
  ] };
  const adjusted = applyTrimOverrides(aiEdit, durations, [3.5, 1.2, 0], [true, false, false]);
  assert.deepEqual(adjusted.cuts.map((cut) => cut.start), [2, 3.5, 0]);
  assert.equal(adjusted.cuts[1].end, 7.5);
  assert.equal(validEdit(adjusted, durations), true);
});

test("an AI edit must be long enough for a published Reel", () => {
  const tooShort = { cuts: [0, 1, 2].map((sourceIndex) => ({ sourceIndex, start: 0, end: 1, overlay: "" })) };
  assert.equal(validEdit(tooShort, [5, 5, 5]), false);
  const longEnough = { cuts: tooShort.cuts.map((cut) => ({ ...cut, end: 2 })) };
  assert.equal(validEdit(longEnough, [5, 5, 5]), true);
});

test("AI plans may choose two through six shots and each keeps its own target length", () => {
  const base = starterStoryboard("Show my gym routine");
  for (const count of [2, 4, 6]) {
    const plan = { ...base, shots: Array.from({ length: count }, (_, index) => ({ ...base.shots[index % 3], label: `Shot ${index + 1}`, seconds: index + 2 })) };
    assert.doesNotThrow(() => storyboardSchema.parse(plan));
    const durations = Array(count).fill(16);
    const edit = starterEdit(plan, durations);
    assert.equal(edit.cuts.length, count);
    assert.equal(validEdit(edit, durations), true);
    assert.deepEqual(edit.cuts.map((cut) => cut.end), plan.shots.map((shot) => shot.seconds));
  }
  assert.equal(storyboardSchema.safeParse({ ...base, shots: base.shots.slice(0, 1) }).success, false);
  assert.equal(storyboardSchema.safeParse({ ...base, shots: Array(7).fill(base.shots[0]) }).success, false);
});

test("manual in and out points override AI estimates without changing other cuts", () => {
  const plan = starterStoryboard("Show my gym routine");
  const durations = [20, 18, 15];
  const ai = { cuts: [
    { sourceIndex: 2, start: 2, end: 5, overlay: "First" },
    { sourceIndex: 0, start: 1, end: 7, overlay: "Second" },
    { sourceIndex: 1, start: 3, end: 8, overlay: "Third" },
  ] };
  const adjusted = applyTrimOverrides(ai, durations, [0, 4, 0], [false, true, false], [null, 10, 12]);
  assert.deepEqual(adjusted.cuts.map(({ start, end }) => [start, end]), [[2, 12], [1, 7], [4, 10]]);
  assert.equal(validEdit(adjusted, durations), true);
  assert.equal(validEdit({ cuts: adjusted.cuts.slice(0, 2) }, durations), false);
  assert.equal(validEdit({ cuts: [adjusted.cuts[0], adjusted.cuts[0], adjusted.cuts[2]] }, durations), false);
  assert.equal(followupStoryboard({ ...plan, shots: [...plan.shots, ...plan.shots] }).shots.length, 6);
});
