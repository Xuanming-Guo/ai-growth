import assert from "node:assert/strict";
import test from "node:test";
import { MANCHESTER_BUSINESS_DIRECTORY, matchManchesterBusinesses } from "../lib/manchester-business-directory.ts";

test("directory entries have official HTTPS provenance and distinct public contacts", () => {
  assert.ok(MANCHESTER_BUSINESS_DIRECTORY.length >= 10);
  const seen = new Set();
  for (const entry of MANCHESTER_BUSINESS_DIRECTORY) {
    const website = new URL(entry.website);
    const source = new URL(entry.sourceUrl);
    const contactSource = new URL(entry.contactSourceUrl);
    assert.equal(website.protocol, "https:");
    assert.equal(source.protocol, "https:");
    assert.equal(contactSource.protocol, "https:");
    assert.equal(source.hostname.replace(/^www\./, ""), website.hostname.replace(/^www\./, ""));
    assert.equal(contactSource.hostname.replace(/^www\./, ""), website.hostname.replace(/^www\./, ""));
    assert.match(entry.contactEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    assert.equal(entry.checkedAt, "2026-12-05");
    assert.equal(entry.provenance, "source-checked-directory");
    assert.ok(entry.tags.length >= 2);
    assert.ok(!seen.has(website.hostname));
    seen.add(website.hostname);
  }
});

test("relevant accounts get topical local leads with contact emails", () => {
  for (const [theme, expected] of [
    ["gym workout tips and lifting", "Proper Gym"],
    ["outfit styling and vintage fashion", "SYLK"],
    ["Manchester coffee and brunch", "Gemini Coffee Bar"],
    ["Roblox gaming streams", "NQ64 Manchester Northern Quarter"],
    ["skincare and facials", "HANDS Manchester"],
  ]) {
    const matches = matchManchesterBusinesses([theme]);
    assert.ok(matches.some((lead) => lead.name === expected), theme);
    assert.ok(matches.every((lead) => lead.contactEmail && lead.sourceUrl), theme);
  }
});

test("unknown or empty niches do not receive unrelated brands", () => {
  assert.deepEqual(matchManchesterBusinesses([]), []);
  assert.deepEqual(matchManchesterBusinesses(["machine learning infrastructure"]), []);
  assert.deepEqual(matchManchesterBusinesses(["gym"], 0), []);
  assert.ok(matchManchesterBusinesses(["gym"], 2).length <= 2);
});

test("mixed niches include both kinds of business", () => {
  const matches = matchManchesterBusinesses(["gym training", "outfit styling"], 10);
  assert.ok(matches.some((entry) => entry.tags.includes("fitness")));
  assert.ok(matches.some((entry) => entry.tags.includes("fashion")));
});
