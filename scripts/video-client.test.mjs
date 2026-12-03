import assert from "node:assert/strict";
import test from "node:test";
import { normaliseClipFile } from "../lib/video-client.ts";

test("a phone video with an omitted MIME type can reach the browser decoder", async () => {
  const original = new File([new Uint8Array([0, 1, 2, 3])], "IMG_1234.MOV", { lastModified: 123 });
  const clip = normaliseClipFile(original);
  assert.ok(clip);
  assert.equal(clip.type, "video/quicktime");
  assert.equal(clip.name, original.name);
  assert.equal(clip.lastModified, original.lastModified);
  assert.deepEqual(new Uint8Array(await clip.arrayBuffer()), new Uint8Array(await original.arrayBuffer()));
});

test("an unknown generic MIME type is accepted only with a known video extension", () => {
  assert.equal(normaliseClipFile(new File(["x"], "clip.mp4", { type: "application/octet-stream" }))?.type, "video/mp4");
  assert.equal(normaliseClipFile(new File(["x"], "clip.unknown")), null);
  assert.equal(normaliseClipFile(new File(["x"], "clip.mp4", { type: "image/jpeg" })), null);
});

test("an already recognised video keeps its original File", () => {
  const clip = new File(["x"], "clip.mp4", { type: "video/mp4" });
  assert.equal(normaliseClipFile(clip), clip);
});
