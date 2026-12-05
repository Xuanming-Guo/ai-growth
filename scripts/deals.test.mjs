import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/monitor") return { url: new URL("../lib/monitor.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/outreach-access") return { url: new URL("../lib/outreach-preview.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/server") return { url: "data:text/javascript,export const safeId = id => /^[a-f0-9-]{36}$/.test(id)", shortCircuit: true };
  return nextResolve(specifier, context);
} });

const { parseNewDeal, validContactEmail, validTransition, readDealInput } = await import("../app/api/deals/shared.ts");
const good = { platform: "tiktok", creatorHandle: "@mouse_house06", business: "Local Gym", website: "https://localgym.example/", contactEmail: "HELLO@LOCALGYM.EXAMPLE", contactSourceUrl: "https://www.openstreetmap.org/node/123", pitch: "Hi, I would like to discuss one paid TikTok post for your gym." };

test("normalizes a public-contact deal draft", () => {
  assert.deepEqual(parseNewDeal(good), { ...good, creatorHandle: "mouse_house06", contactEmail: "hello@localgym.example" });
});

test("rejects unsafe or unsupported contact details", () => {
  assert.equal(validContactEmail("hello@example.com?bcc=someone@example.com"), null);
  assert.equal(parseNewDeal({ ...good, website: "http://localgym.example/" }), null);
  assert.equal(parseNewDeal({ ...good, contactSourceUrl: "http://www.openstreetmap.org/node/123" }), null);
  assert.equal(parseNewDeal({ ...good, contactSourceUrl: null }), null);
  assert.equal(parseNewDeal({ ...good, platform: "youtube" }), null);
});

test("status moves only forward and paid requires an agreement", () => {
  assert.equal(validTransition("draft", "sent"), true);
  assert.equal(validTransition("draft", "paid"), false);
  assert.equal(validTransition("sent", "replied"), true);
  assert.equal(validTransition("replied", "agreed"), true);
  assert.equal(validTransition("agreed", "paid"), true);
  assert.equal(validTransition("paid", "draft"), false);
  assert.equal(validTransition("sent", "closed"), true);
});

test("rejects oversized JSON input", async () => {
  const request = new Request("https://example.com/api/deals", { method: "POST", body: JSON.stringify({ pitch: "x".repeat(8_001) }) });
  assert.equal(await readDealInput(request), null);
});
