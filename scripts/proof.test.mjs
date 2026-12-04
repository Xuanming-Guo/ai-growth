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

test("template pitch leads with real numbers and asks for one test post", () => {
  const { message, followUp } = templatePitch("gymgirl", "Myprotein", buildProof([1000, 1100, 1200, 13000]), "5am routine", "I drink their whey after every session.");
  assert.match(message, /like Myprotein\. I drink their whey after every session\. My posts/);
  assert.match(message, /usually get around 1,150 views/);
  assert.match(message, /13,000, 11\.3x my normal/);
  assert.match(message, /single paid post/);
  assert.match(followUp, /Myprotein/);
});

test("every message asks for one paid reel at the top of the illustrative range; replies counter a free-product offer", () => {
  const proof = buildProof([1000, 1100, 1200, 13000]);
  assert.equal(askPrice(proof), 17);
  assert.match(templatePitch("a", "Gymshark", proof, "").message, /one reel for Gymshark in that same format, for £17/);
  const reply = templatePitch("a", "Gymshark", proof, "", "", "reply", "a free hoodie for 2 posts.");
  assert.match(reply.message, /thanks so much for reaching out/);
  assert.match(reply.message, /offer of a free hoodie for 2 posts\. /);
  assert.match(reply.message, /For one reel my rate is £17/);
});
