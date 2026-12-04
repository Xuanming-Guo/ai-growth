import assert from "node:assert/strict";
import test from "node:test";
import { allocateEarnings, instagramShortcode, makeCode, pounds } from "../lib/campaign.ts";

test("earnings are paid in join order until the budget runs out", () => {
  const paid = allocateEarnings([
    { id: "b", views: 3000, createdAt: 2 },
    { id: "a", views: 2500, createdAt: 1 },
    { id: "c", views: null, createdAt: 3 },
    { id: "d", views: 9000, createdAt: 4 },
  ], 1000, 5000);
  assert.equal(paid.get("a"), 2500);
  assert.equal(paid.get("b"), 2500);
  assert.equal(paid.get("c"), 0);
  assert.equal(paid.get("d"), 0);
});

test("money and links are formatted and parsed safely", () => {
  assert.equal(pounds(5000), "£50");
  assert.equal(pounds(1250), "£12.50");
  assert.equal(instagramShortcode("https://www.instagram.com/reel/DgR1Tb7jjgV/?igsh=x"), "DgR1Tb7jjgV");
  assert.equal(instagramShortcode("https://www.instagram.com/thedailyfit.uk/reel/DgR1Tb7jjgV/"), "DgR1Tb7jjgV");
  assert.equal(instagramShortcode("https://example.com/reel/abc"), null);
  assert.match(makeCode("Gail's Bakery"), /^GAILS\d{2}$/);
  assert.match(makeCode("123"), /^LOCAL\d{2}$/);
});
