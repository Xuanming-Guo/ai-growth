import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAccountContextResearch } from "../lib/account-context-wire.ts";

const official = "https://creator.example/about";
const first = "https://www.tiktok.com/@example/video/123";
const second = "https://www.tiktok.com/@example/video/456";

function answer(location, facts = [], citations = []) {
  return { content: [{ type: "text", text: JSON.stringify({ accountType: "creator", captionInference: "", externalFacts: facts, location }),
    citations: citations.map((url) => ({ type: "web_search_result_location", url })) }] };
}

test("accepts a non-Manchester base only when tied to a cited account source", () => {
  const result = parseAccountContextResearch(answer(
    { name: "Bristol", basis: "official_source", sourceUrls: [official] },
    [{ text: "This creator is based in Bristol.", sourceUrl: official }], [official],
  ));
  assert.deepEqual(result?.location, { name: "Bristol", basis: "official_source", sourceUrls: [official] });
});

test("does not turn a travel mention or uncited page into an account base", () => {
  const captions = new Map([[first, "Day trip to Leeds today"]]);
  assert.equal(parseAccountContextResearch(answer(
    { name: "Leeds", basis: "repeated_post_captions", sourceUrls: [first, second] },
  ), captions)?.location, null);
  assert.equal(parseAccountContextResearch(answer(
    { name: "Bristol", basis: "official_source", sourceUrls: [official] },
    [{ text: "Based in Bristol", sourceUrl: official }], [],
  ))?.location, null);
});

test("accepts repeated explicit location statements from different scanned posts", () => {
  const captions = new Map([[first, "I am based in Leeds and make food videos"], [second, "Living in Leeds while creating food reviews"]]);
  const result = parseAccountContextResearch(answer(
    { name: "Leeds", basis: "repeated_post_captions", sourceUrls: [first, second] },
  ), captions);
  assert.deepEqual(result?.location, { name: "Leeds", basis: "repeated_post_captions", sourceUrls: [first, second] });
});

test("keeps a web citation from a paused research turn when final JSON arrives later", () => {
  const result = parseAccountContextResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: official, title: "About the creator" }] },
    { type: "text", text: "Checking the official page." },
    { type: "text", text: JSON.stringify({ accountType: "creator", captionInference: "",
      externalFacts: [{ text: "Based in Bristol", sourceUrl: official }],
      location: { name: "Bristol", basis: "official_source", sourceUrls: [official] } }) },
  ] });
  assert.equal(result?.location?.name, "Bristol");
});
