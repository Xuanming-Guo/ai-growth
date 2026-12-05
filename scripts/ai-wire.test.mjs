import assert from "node:assert/strict";
import test from "node:test";
import { effortForAction, jpegImageContent, parseStructuredResponse, structuredRequest } from "../lib/ai-wire.ts";

test("saved opening JPEG becomes a bounded low-detail AI image", () => {
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0x81]);
  const image = jpegImageContent(bytes);
  assert.equal(image?.detail, "low");
  assert.deepEqual(Buffer.from(image.image_url.split(",")[1], "base64"), Buffer.from(bytes));
  assert.equal(jpegImageContent(Uint8Array.from([0, 1, 2])), null);
  assert.equal(jpegImageContent(new Uint8Array(250_001)), null);
});

test("Claude request uses structured output and base64 JPEG frames", () => {
  const schema = { type: "object", properties: { shots: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 } }, required: ["shots"], additionalProperties: false };
  const content = [{ type: "input_text", text: "Gym Reel" }, { type: "input_image", image_url: "data:image/jpeg;base64,/9j/", detail: "low" }];
  const request = structuredRequest("claude-haiku-5-5", schema, content, "Make three shots.");
  assert.equal(request.model, "claude-haiku-5-5");
  assert.equal(request.system, "Make three shots.");
  assert.equal(request.max_tokens, 2048);
  assert.deepEqual(request.output_config.format, { type: "json_schema", schema: { type: "object", properties: { shots: { type: "array", items: { type: "string" } } }, required: ["shots"], additionalProperties: false } });
  assert.deepEqual(request.messages, [{ role: "user", content: [{ type: "text", text: "Gym Reel" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "/9j/" } }] }]);
  assert.throws(() => structuredRequest("claude-haiku-5-5", schema, [{ type: "input_image", image_url: "https://example.com/photo.jpg", detail: "low" }], "Make three shots."), /JPEG data URL/);
});

test("Claude response accepts complete structured text, including split text parts", () => {
  const response = { stop_reason: "end_turn", content: [{ type: "text", text: '{"title":' }, { type: "text", text: '"Gym Reel"}' }] };
  assert.deepEqual(parseStructuredResponse(response), { title: "Gym Reel" });
});

test("Claude response rejects incomplete, refused, and malformed results", () => {
  assert.throws(() => parseStructuredResponse({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] }), /did not finish/);
  assert.throws(() => parseStructuredResponse({ stop_reason: "refusal", content: [] }), /refused/);
  assert.throws(() => parseStructuredResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "{" }] }), /invalid JSON/);
});

test("substantive strategy and video work uses medium effort; simple drafts remain low", () => {
  assert.equal(effortForAction("creator_strategy"), "medium");
  assert.equal(effortForAction("creator_strategy_revision"), "medium");
  assert.equal(effortForAction("prepared_video_script"), "medium");
  assert.equal(effortForAction("next_post_draft"), "medium");
  assert.equal(effortForAction("creator_video_review"), "medium");
  assert.equal(effortForAction("brand_pitch"), "low");
  const request = structuredRequest("claude-sonnet-5-5", { type: "object", properties: {}, required: [], additionalProperties: false }, [{ type: "input_text", text: "Plan" }], "Plan it", 3000, effortForAction("prepared_video_script"));
  assert.equal(request.model, "claude-sonnet-5-5");
  assert.equal(request.max_tokens, 3000);
  assert.equal(request.output_config.effort, "medium");
});
