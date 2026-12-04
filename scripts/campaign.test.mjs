import assert from "node:assert/strict";
import test from "node:test";
import { allocateEstimatedOwed, instagramShortcode, makeCode, pounds } from "../lib/campaign.ts";

test("only public verified views create an estimated amount owed within the stated budget", () => {
  const owed = allocateEstimatedOwed([
    { id: "b", views: 3000, viewsSource: "instagram_public", createdAt: 2 },
    { id: "a", views: 2500, viewsSource: "self_reported", createdAt: 1 },
    { id: "c", views: null, viewsSource: "pending", createdAt: 3 },
    { id: "d", views: 9000, viewsSource: "instagram_public", createdAt: 5 },
    { id: "e", views: 1500, viewsSource: "instagram_public", createdAt: 4 },
  ], 1000, 5000);
  assert.equal(owed.get("a"), 0);
  assert.equal(owed.get("b"), 3000);
  assert.equal(owed.get("c"), 0);
  assert.equal(owed.get("e"), 1500);
  assert.equal(owed.get("d"), 500);
});

test("money and exact Instagram post links are formatted and parsed safely", () => {
  assert.equal(pounds(5000), "£50");
  assert.equal(pounds(1250), "£12.50");
  assert.equal(instagramShortcode("https://www.instagram.com/reel/DgR1Tb7jjgV/?igsh=x"), "DgR1Tb7jjgV");
  assert.equal(instagramShortcode("https://www.instagram.com/thedailyfit.uk/reel/DgR1Tb7jjgV/"), "DgR1Tb7jjgV");
  assert.equal(instagramShortcode("https://instagram.com/p/DgR1Tb7jjgV"), "DgR1Tb7jjgV");
  assert.equal(instagramShortcode("http://instagram.com/reel/DgR1Tb7jjgV/"), null);
  assert.equal(instagramShortcode("https://instagram.com.evil.example/reel/DgR1Tb7jjgV/"), null);
  assert.equal(instagramShortcode("https://instagram.com@evil.example/reel/DgR1Tb7jjgV/"), null);
  assert.equal(instagramShortcode("https://www.instagram.com:8443/reel/DgR1Tb7jjgV/"), null);
  assert.equal(instagramShortcode("https://www.instagram.com/reel/DgR1Tb7jjgV/extra"), null);
  assert.equal(instagramShortcode("https://evil.example/?next=instagram.com/reel/DgR1Tb7jjgV"), null);
  assert.equal(instagramShortcode("https://example.com/reel/abc"), null);
  assert.match(makeCode("Gail's Bakery"), /^GAILS\d{2}$/);
  assert.match(makeCode("123"), /^LOCAL\d{2}$/);
});
