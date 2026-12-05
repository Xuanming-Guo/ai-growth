import { test } from "node:test";
import assert from "node:assert/strict";
import { measuredReach, parseAffiliateResearch } from "../lib/affiliate-research-wire.ts";

test("creator reach uses measured median views rather than a viral outlier", () => {
  assert.deepEqual(measuredReach([{ views: 100 }, { views: 200 }, { views: 300_000 }]), {
    postsMeasured: 3, medianViews: 200, bestViews: 300_000, tier: "early",
  });
  assert.equal(measuredReach([{ views: 5_000 }, { views: 6_000 }]).tier, "growing");
  assert.equal(measuredReach([{ views: 50_000 }]).tier, "established");
  assert.equal(measuredReach([{ views: null }, { views: -1 }]).tier, "unknown");
});

test("affiliate program requires a cited brand-hosted application page and explicit fit uncertainty", () => {
  const url = "https://examplebrand.com/pages/affiliate-program";
  const message = { content: [
    { type: "web_search_tool_result", content: [{ url, title: "Example Brand Affiliate Program" }] },
    { type: "text", text: JSON.stringify({ niche: "fitness", programs: [
      { brand: "Example Brand", programName: "Affiliate Program", programUrl: url, sourceUrl: url,
        applicationProcess: "Apply through the published form.", whyRelevant: "Sampled posts discuss training.",
        eligibilityNote: "Follower minimum is not stated on this page.",
        reachFit: "The account is in the early measured-view band; acceptance is unknown.",
        applicationDraft: "Subject: Creator application\nHello" },
      { brand: "Made Up", programName: "Affiliate", programUrl: "https://madeup.com/affiliate", sourceUrl: "https://madeup.com/affiliate",
        applicationProcess: "Apply", whyRelevant: "Fitness", eligibilityNote: "None", reachFit: "Early", applicationDraft: "Hello" },
    ] }) },
  ] };
  const result = parseAffiliateResearch(message);
  assert.equal(result?.programs.length, 1);
  assert.equal(result?.programs[0].sourceUrl, url);
  assert.match(result?.programs[0].reachFit || "", /early/);
});

test("an event creator programme without an affiliate or referral offer is excluded", () => {
  const url = "https://events.example/creator-programme/";
  const result = parseAffiliateResearch({ content: [
    { type: "web_search_tool_result", content: [{ url, title: "Creator Programme" }] },
    { type: "text", text: JSON.stringify({ niche: "events", programs: [{
      brand: "Events", programName: "Creator Programme", programUrl: url, sourceUrl: url,
      applicationProcess: "Apply online", whyRelevant: "Events", eligibilityNote: "Not stated",
      reachFit: "Tentative", applicationDraft: "Subject: Application\nHello",
    }] }) },
  ] });
  assert.deepEqual(result?.programs, []);
});

test("affiliate research keeps earlier citations and parses final JSON after search narration", () => {
  const url = "https://examplebrand.com/pages/affiliate-program";
  const program = { brand: "Example Brand", programName: "Affiliate Program", programUrl: url, sourceUrl: url,
    applicationProcess: "Apply using the published form.", whyRelevant: "Recurring training posts.",
    eligibilityNote: "Follower threshold is not stated.", reachFit: "Tentative fit for an early account.",
    applicationDraft: "Subject: Application\nHello" };
  const result = parseAffiliateResearch({ content: [
    { type: "web_search_tool_result", content: [{ url, title: "Example Brand Affiliate Program" }] },
    { type: "text", text: "I will check the brand's official application process." },
    { type: "text", text: `\u0060\u0060\u0060json\n${JSON.stringify({ niche: "training", programs: [program] })}\n\u0060\u0060\u0060` },
  ] });
  assert.equal(result?.niche, "training");
  assert.equal(result?.programs.length, 1);
  assert.equal(result?.programs[0].sourceUrl, url);
});
