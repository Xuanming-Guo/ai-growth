import assert from "node:assert/strict";
import test from "node:test";
import { parseAccountContextResearch } from "../lib/account-context-wire.ts";

test("keeps caption inference separate from exactly cited external facts", () => {
  const result = parseAccountContextResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: "https://example.org/about", title: "About" }] },
    { type: "text", text: JSON.stringify({ accountType: "business", captionInference: "Sampled captions appear to discuss student startups.", externalFacts: [
      { text: "The organisation runs a Manchester accelerator.", sourceUrl: "https://example.org/about" },
      { text: "It offers a £10,000 sponsorship budget.", sourceUrl: "https://example.org/fabricated" },
    ] }) },
  ] });
  assert.deepEqual(result, { accountType: "business", captionInference: "Sampled captions appear to discuss student startups.", externalFacts: [
    { text: "The organisation runs a Manchester accelerator.", sourceUrl: "https://example.org/about", sourceTitle: "About" },
  ] });
});

test("rejects unsafe citations and invalid model output", () => {
  assert.equal(parseAccountContextResearch({ content: [{ type: "text", text: "not JSON" }] }), null);
  const result = parseAccountContextResearch({ content: [
    { type: "text", text: JSON.stringify({ accountType: "unrecognised", captionInference: "A possible business.", externalFacts: [
      { text: "An invented assertion about this account.", sourceUrl: "http://127.0.0.1/private" },
    ] }) },
  ] });
  assert.equal(result?.accountType, "unknown");
  assert.deepEqual(result?.externalFacts, []);
});
