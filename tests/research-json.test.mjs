import assert from "node:assert/strict";
import test from "node:test";
import { researchJsonObject, researchResponseShape } from "../lib/research-json.ts";
import { parseAccountContextResearch } from "../lib/account-context-wire.ts";
import { parseAffiliateResearch } from "../lib/affiliate-research-wire.ts";

const accepts = (value) => value && typeof value === "object" && Array.isArray(value.programs);
test("extracts complete structured output surrounded by narration and Markdown", () => {
  const actual = researchJsonObject(['I found these sources. ```json\n{"programs":[{"draft":"Say \\\"hello\\\" {team}"}]}\n```\nAll results cited.'], accepts);
  assert.equal(actual.programs[0].draft, 'Say "hello" {team}');
});
test("rejects truncated JSON rather than inventing the missing output", () => {
  assert.equal(researchJsonObject(['{"programs":[{"brand":"Example"}'], accepts), null);
});
test("joins text blocks when citations split a final JSON object", () => {
  assert.deepEqual(researchJsonObject(['{"programs":', '[], "niche":"fitness"}'], accepts), { programs: [], niche: "fitness" });
});
test("joins a JSON string split across cited text blocks without introducing a newline", () => {
  assert.deepEqual(researchJsonObject(['{"programs":[], "niche":"fit', 'ness"}'], accepts), { programs: [], niche: "fitness" });
});
test("ignores unrelated earlier objects and selects the final valid schema", () => {
  assert.deepEqual(researchJsonObject(['{"query":"fitness affiliates"}', 'Final: {"programs":[]}'], accepts), { programs: [] });
});
const error = { type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } };
test("account parser retains valid caption inference when a search tool returns an error object", () => {
  const result = parseAccountContextResearch({ content: [error, { type: "text", text: 'Result: {"accountType":"creator","accountNiche":"gym workouts","captionInference":"Tentative gym themes from posts","externalFacts":[],"location":null}' }] });
  assert.equal(result.accountNiche, "gym workouts");
  assert.deepEqual(result.externalFacts, []);
  assert.equal(result.location, null);
});
test("affiliate parser safely ignores a search error and keeps only cited programs", () => {
  const result = parseAffiliateResearch({ content: [error, { type: "text", text: '{"niche":"fitness","programs":[]}' }] });
  assert.equal(result?.niche, "fitness");
  assert.deepEqual(result?.programs, []);
  assert.equal(result?.diagnostics.outcome, "no_model_programs");
});
test("diagnostic summaries exclude account text while preserving search error codes", () => {
  const shape = researchResponseShape([error, { type: "text", text: "private test payload" }], "max_tokens");
  assert.deepEqual(shape.searchErrors, ["max_uses_exceeded"]);
  assert.equal(shape.stopReason, "max_tokens");
  assert.equal(JSON.stringify(shape).includes("private test payload"), false);
});
