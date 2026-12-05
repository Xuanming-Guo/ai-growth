import assert from "node:assert/strict";
import test from "node:test";
import { parseAffiliateResearch } from "../lib/affiliate-research-wire.ts";

const example = { brand: "North Gym", programName: "North Gym ambassador programme",
  programUrl: "https://northgym.example/ambassadors", sourceUrl: "https://northgym.example/ambassadors",
  applicationProcess: "Review the programme terms and complete the form linked from the brand page.",
  whyRelevant: "The sampled posts discuss gym routines.",
  applicationDraft: "Subject: Ambassador application\n\nHello North Gym,\n\nI create fitness content as @creator.\nMay I apply?\n\nThanks,\n[Your name]" };

test("keeps a program only when the exact brand-hosted page was returned by web search", () => {
  const result = parseAffiliateResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: example.sourceUrl, title: "Ambassador programme" }] },
    { type: "text", text: JSON.stringify({ niche: "Fitness", programs: [example, {
      ...example, brand: "Invented", programUrl: "https://invented.example/affiliate", sourceUrl: "https://invented.example/affiliate",
    }] }) },
  ] });
  assert.equal(result?.niche, "Fitness");
  assert.equal(result?.programs.length, 1);
  assert.equal(result?.programs[0].applicationUrl, example.sourceUrl);
  assert.equal(result?.programs[0].sourceTitle, "Ambassador programme");
});

test("rejects a model-supplied external portal and same-looking but different official host", () => {
  const result = parseAffiliateResearch({ content: [
    { type: "text", citations: [{ type: "web_search_result_location", url: example.sourceUrl, title: "Official" }],
      text: JSON.stringify({ niche: "Fitness", programs: [
        { ...example, applicationUrl: "https://fake-apply.example/collect", sourceUrl: "https://othergym.example/program" },
        { ...example, applicationUrl: "https://fake-apply.example/collect" },
      ] }) },
  ] });
  assert.equal(result?.programs.length, 1);
  assert.equal(result?.programs[0].applicationUrl, example.sourceUrl);
});

test("rejects unsafe citations, social listings, malformed model responses", () => {
  assert.equal(parseAffiliateResearch({ content: [{ type: "text", text: "not json" }] }), null);
  const result = parseAffiliateResearch({ content: [
    { type: "web_search_tool_result", content: [
      { url: "https://instagram.com/northgym", title: "Instagram" },
      { url: "http://127.0.0.1/private", title: "Private" },
    ] },
    { type: "text", text: JSON.stringify({ niche: "Fitness", programs: [
      { ...example, programUrl: "https://instagram.com/northgym", sourceUrl: "https://instagram.com/northgym" },
    ] }) },
  ] });
  assert.deepEqual(result?.programs, []);
});

test("a generic cited brand home page cannot establish an affiliate programme", () => {
  const result = parseAffiliateResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: "https://northgym.example/", title: "North Gym" }] },
    { type: "text", text: JSON.stringify({ niche: "Fitness", programs: [
      { ...example, programUrl: "https://northgym.example/", sourceUrl: "https://northgym.example/" },
    ] }) },
  ] });
  assert.deepEqual(result?.programs, []);
});
