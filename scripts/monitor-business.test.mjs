import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export const env = {}", shortCircuit: true };
    if (specifier === "@/lib/server") return { url: "data:text/javascript,export const database = () => { throw new Error('Not used by parser tests') }", shortCircuit: true };
    if (specifier === "@/lib/monitor-business-contacts") return { url: new URL("../lib/monitor-business-contacts.ts", import.meta.url).href, shortCircuit: true };
    if (specifier === "@/lib/manchester-business-directory") return { url: new URL("../lib/manchester-business-directory.ts", import.meta.url).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const { parseLocalBusinessResearch, parseOsmLocalBusinesses } = await import("../lib/monitor-business.ts");

test("returns only leads backed by an official-site citation", () => {
  const body = { content: [{
    type: "text",
    text: JSON.stringify({ leads: [
      { name: "  Local Gym  ", website: "https://localgym.example/", reason: "  Gym in Manchester  ", sourceUrl: "https://localgym.example/about" },
      { name: "Uncited Gym", website: "https://other.example/", reason: "Gym", sourceUrl: "https://other.example/about" },
      { name: "Directory", website: "https://directory.example/gym", reason: "Gym", sourceUrl: "https://localgym.example/about" },
    ] }),
    citations: [{ type: "web_search_result_location", url: "https://localgym.example/about" }],
  }] };
  assert.deepEqual(parseLocalBusinessResearch(body), [{ name: "Local Gym", website: "https://localgym.example/", reason: "Gym in Manchester", sourceUrl: "https://localgym.example/about", businessScope: "unknown" }]);
});

test("rejects uncited, invalid, and unsafe links", () => {
  const lead = { name: "Gym", website: "https://gym.example/", reason: "Local gym", sourceUrl: "https://gym.example/" };
  assert.deepEqual(parseLocalBusinessResearch({ content: [{ type: "text", text: JSON.stringify({ leads: [lead] }) }] }), []);
  assert.deepEqual(parseLocalBusinessResearch({ content: [{ type: "text", text: JSON.stringify({ leads: [{ ...lead, website: "http://gym.example/" }] }), citations: [{ type: "web_search_result_location", url: lead.sourceUrl }] }] }), []);
  assert.deepEqual(parseLocalBusinessResearch({ content: [{ type: "text", text: "not JSON", citations: [{ type: "web_search_result_location", url: lead.sourceUrl }] }] }), []);
});

test("accepts a real web-search result when JSON text has no inline citation", () => {
  const lead = { name: "Local Gym", website: "https://gym.example/", reason: "Gym in Manchester", sourceUrl: "https://gym.example/about" };
  const result = parseLocalBusinessResearch({ content: [
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://gym.example/about" }] },
    { type: "text", text: JSON.stringify({ leads: [lead] }) },
  ] });
  assert.deepEqual(result, [{ ...lead, businessScope: "unknown" }]);
});

test("rejects an uncited source path even when another page on the official host is cited", () => {
  const lead = { name: "Local Gym", website: "https://gym.example/", reason: "Gym in Leeds",
    sourceUrl: "https://gym.example/locations/leeds" };
  const result = parseLocalBusinessResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: "https://gym.example/careers" }] },
    { type: "text", text: JSON.stringify({ leads: [lead] }) },
  ] });
  assert.deepEqual(result, []);
});

test("accepts canonical equivalent citation URLs without dropping source path requirements", () => {
  const lead = { name: "Local Gym", website: "https://gym.example/", reason: "Gym in Manchester",
    sourceUrl: "https://GYM.EXAMPLE:443/about" };
  const result = parseLocalBusinessResearch({ content: [
    { type: "web_search_tool_result", content: [{ url: "https://gym.example/about" }] },
    { type: "text", text: JSON.stringify({ leads: [lead] }) },
  ] });
  assert.equal(result[0]?.sourceUrl, "https://gym.example/about");
});

test("keeps a citation from an earlier web-search turn and parses the final JSON", () => {
  const url = "https://startupvenue.example/about";
  const result = parseLocalBusinessResearch({ content: [
    { type: "web_search_tool_result", content: [{ url }] },
    { type: "text", text: "Checking official sources." },
    { type: "text", text: JSON.stringify({ leads: [{ name: "Startup Venue", website: "https://startupvenue.example/",
      reason: "Hosts founder events in Bristol", sourceUrl: url }] }) },
  ] });
  assert.deepEqual(result.map((lead) => lead.name), ["Startup Venue"]);
});

test("keeps successful citations when another search returns an API error object", () => {
  const sourceUrl = "https://startupvenue.example/events";
  const lead = { name: "Startup Venue", website: "https://startupvenue.example/",
    reason: "Hosts founder events in Bristol", sourceUrl };
  // Anthropic returns HTTP 200 for these tool-level errors; content is an
  // object on failure and an array on success. Both can occur in one turn.
  const result = parseLocalBusinessResearch({ content: [
    { type: "web_search_tool_result", tool_use_id: "srvtoolu_success", content: [{ type: "web_search_result", url: sourceUrl }] },
    { type: "web_search_tool_result", tool_use_id: "srvtoolu_error", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
    { type: "text", text: JSON.stringify({ leads: [lead] }) },
  ] });
  assert.deepEqual(result, [{ ...lead, businessScope: "unknown" }]);
});

test("a search error or empty search result alone cannot supply citation evidence", () => {
  const lead = { name: "Startup Venue", website: "https://startupvenue.example/",
    reason: "Hosts founder events in Bristol", sourceUrl: "https://startupvenue.example/events" };
  for (const content of [[], { type: "web_search_tool_result_error", error_code: "unavailable" }]) {
    assert.deepEqual(parseLocalBusinessResearch({ content: [
      { type: "web_search_tool_result", content },
      { type: "text", text: JSON.stringify({ leads: [lead] }) },
    ] }), []);
  }
});

test("malformed outer content is rejected without throwing", () => {
  for (const body of [undefined, null, {}, { content: null }, { content: "not blocks" },
    { content: {} }, { content: [null, 3, "invalid block"] }]) {
    assert.deepEqual(parseLocalBusinessResearch(body), []);
  }
});

test("parses a final JSON answer split across text blocks after earlier narration", () => {
  const sourceUrl = "https://startupvenue.example/events";
  const lead = { name: "Startup Venue", website: "https://startupvenue.example/",
    reason: "Hosts founder events in Bristol", sourceUrl };
  const result = parseLocalBusinessResearch({ content: [
    { type: "text", text: "I am checking the official pages first." },
    { type: "web_search_tool_result", content: [{ type: "web_search_result", url: sourceUrl }] },
    { type: "text", text: "```json\n{\"leads\":[" },
    { type: "text", text: `${JSON.stringify(lead)}]}\n\u0060\u0060\u0060` },
  ] });
  assert.deepEqual(result, [{ ...lead, businessScope: "unknown" }]);
});

test("maps cited local fashion shops without treating a listing as sponsorship interest", () => {
  const elements = [
    { type: "node", id: 357169391, tags: { name: "Rivet and Hide", shop: "clothes", website: "https://www.rivetandhide.com/" } },
    { type: "way", id: 22, tags: { name: "Unsafe listing", website: "http://example.org/" } },
    { type: "node", id: 23, tags: { name: "Social only", website: "https://www.instagram.com/localshop/" } },
  ];
  assert.deepEqual(parseOsmLocalBusinesses({ elements }, "fashion"), [{
    name: "Rivet and Hide",
    website: "https://www.rivetandhide.com/",
    reason: "Listed as a clothing, footwear or jewellery shop near Manchester city centre on OpenStreetMap.",
    sourceUrl: "https://www.openstreetmap.org/node/357169391",
  }]);
});

test("shows only a public business email present in the cited map listing", () => {
  const elements = [
    { type: "node", id: 11, tags: { name: "No contact", website: "https://one.example/" } },
    { type: "node", id: 12, tags: { name: "Listed contact", website: "https://two.example/", "contact:email": "Hello@Two.Example" } },
    { type: "node", id: 13, tags: { name: "Unsafe contact", website: "https://three.example/", email: "hello@three.example?bcc=other@example.com" } },
  ];
  const leads = parseOsmLocalBusinesses({ elements }, "food");
  assert.equal(leads[0].name, "Listed contact");
  assert.equal(leads[0].contactEmail, "hello@two.example");
  assert.equal(leads[0].contactSourceUrl, "https://www.openstreetmap.org/node/12");
  assert.equal(leads.find((lead) => lead.name === "Unsafe contact").contactEmail, undefined);
});
