import assert from "node:assert/strict";
import test from "node:test";
import { askPrice, buildProof, parseCount, templatePitch } from "../lib/proof.ts";

test("proof card: usual is the median, best is the top post, with illustrative rate estimates", () => {
  const proof = buildProof([1200, 1300, 1400, 48000, 1100]);
  assert.equal(proof.usualViews, 1300);
  assert.equal(proof.bestViews, 48000);
  assert.equal(proof.score, 36.9);
  assert.deepEqual(proof.usualWorth, [7, 20]);
  assert.deepEqual(proof.bestWorth, [240, 720]);
  assert.equal(buildProof([100, 200]), null);
  assert.equal(buildProof([0, 0, 0]), null);
});

test("typed counts accept k and m", () => {
  assert.equal(parseCount("12k"), 12000);
  assert.equal(parseCount("1.2m"), 1200000);
  assert.equal(parseCount("3,400"), 3400);
  assert.ok(Number.isNaN(parseCount("lots")));
});

test("public TikTok proof uses the same median and best as the displayed scan", () => {
  const proof = buildProof([450, 850, 850, 900, 1270]);
  assert.equal(proof.usualViews, 850);
  assert.equal(proof.bestViews, 1270);
  assert.equal(proof.score, 1.5);
});

test("template pitch leads with real numbers and asks for one test post", () => {
  const { message, followUp } = templatePitch("gymgirl", "Myprotein", buildProof([1000, 1100, 1200, 13000]), "5am routine", "I drink their whey after every session.");
  assert.match(message, /fit between Myprotein and my posts\. I drink their whey after every session\. Across 4 posts checked/);
  assert.match(message, /median is 1,150 views/);
  assert.match(message, /13,000, 11\.3x that median/);
  assert.match(message, /single paid post/);
  assert.match(followUp, /Myprotein/);
});

test("pitches do not invent brand use and name the creator's platform", () => {
  const proof = buildProof([1000, 1100, 1200, 13000]);
  assert.equal(askPrice(proof), 17);
  const instagram = templatePitch("a", "Gymshark", proof, "");
  assert.match(instagram.message, /one reel for Gymshark, for £17/);
  assert.doesNotMatch(instagram.message, /already use|I wear|I buy/i);
  const tiktok = templatePitch("a", "Gymshark", proof, "", "", "pitch", "", "tiktok");
  assert.match(tiktok.message, /one TikTok video for Gymshark, for £17/);
  assert.doesNotMatch(tiktok.message, /reel/i);
  assert.doesNotMatch(tiktok.message, /recent/i);
  const reply = templatePitch("a", "Gymshark", proof, "", "", "reply", "a free hoodie for 2 posts.");
  assert.match(reply.message, /thanks so much for reaching out/);
  assert.match(reply.message, /offer of a free hoodie for 2 posts\. /);
  assert.match(reply.message, /For one reel my rate is £17/);
});
