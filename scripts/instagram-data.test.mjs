import test from "node:test";
import assert from "node:assert/strict";
import { parseInsight, shortcodeFromReelUrl } from "../lib/instagram-data.ts";
import { decryptToken, encryptToken } from "../lib/instagram-crypto.ts";

test("only Instagram Reel permalinks yield a shortcode", () => {
  assert.equal(shortcodeFromReelUrl("https://www.instagram.com/reel/AbC_123-/?utm_source=copy"), "AbC_123-");
  assert.equal(shortcodeFromReelUrl("https://instagram.com/reel/abc"), "abc");
  for (const url of ["http://instagram.com/reel/abc", "https://instagram.com.evil.test/reel/abc", "https://instagram.com/p/abc", "https://instagram.com/reel/abc/extra"]) {
    assert.equal(shortcodeFromReelUrl(url), null);
  }
});

test("missing Instagram insight is unknown, while a real zero stays zero", () => {
  assert.equal(parseInsight({ data: [] }, "views"), null);
  assert.equal(parseInsight({ data: [{ name: "views", values: [{ value: 0 }] }] }, "views"), 0);
  assert.equal(parseInsight({ data: [{ name: "views", values: [{ value: 123 }] }] }, "views"), 123);
  assert.equal(parseInsight({ data: [{ name: "shares", total_value: { value: 8 } }] }, "shares"), 8);
  assert.equal(parseInsight({ data: [{ name: "reels_skip_rate", total_value: { value: 53.2 } }] }, "reels_skip_rate"), 53.2);
  assert.equal(parseInsight({ data: [{ name: "likes", values: [{ value: -1 }] }] }, "likes"), null);
});

test("Instagram tokens are encrypted and reject the wrong key or tampering", async () => {
  const cipher = await encryptToken("private-instagram-token", "long-app-secret-for-test");
  assert.ok(!cipher.includes("private-instagram-token"));
  assert.equal(await decryptToken(cipher, "long-app-secret-for-test"), "private-instagram-token");
  await assert.rejects(() => decryptToken(cipher, "wrong-app-secret"));
  const [version, iv, ciphertext] = cipher.split(".");
  const tampered = `${version}.${iv}.${ciphertext[0] === "A" ? "B" : "A"}${ciphertext.slice(1)}`;
  await assert.rejects(() => decryptToken(tampered, "long-app-secret-for-test"));
});
