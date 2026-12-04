import assert from "node:assert/strict";
import test from "node:test";
import { parseCitedResearch } from "../lib/niche-research-wire.ts";

test("keeps uncited sentence openings when later fragments carry citations", () => {
  const result = parseCitedResearch({ content: [
    { type: "text", text: "A broader study suggests trying weekday evenings, " },
    { type: "text", text: "while weekends vary by audience.", citations: [{ type: "web_search_result_location", url: "https://example.org/study", title: "Timing study" }] },
  ] });
  assert.equal(result?.note, "A broader study suggests trying weekday evenings, while weekends vary by audience.");
  assert.deepEqual(result?.sources, [{ url: "https://example.org/study", title: "Timing study" }]);
});

test("rejects uncited or unsafe research links", () => {
  assert.equal(parseCitedResearch({ content: [{ type: "text", text: "No cited source." }] }), null);
  assert.equal(parseCitedResearch({ content: [{ type: "text", text: "Bad citation.", citations: [{ type: "web_search_result_location", url: "javascript:alert(1)" }] }] }), null);
});
