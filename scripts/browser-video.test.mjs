import assert from "node:assert/strict";
import test from "node:test";
import { allowedMediaUrl, selectedPostId, parsePostMedia, parseTikwmMedia, sampleImageUrls, boundedMediaBody, fetchPublicMedia } from "../lib/public-post-media.ts";
import { sourcePosition, inspectionPositions, sceneText } from "../lib/browser-video.ts";
import { privateFramesSchema, privateInspectionResult } from "../lib/browser-inspection.ts";

const id = "7628638021260283158", handle = "sample.creator";
const goodUrl = "https://v16.tiktokcdn.com/video.mp4";

test("media allowlist rejects credential, scheme, port, and suffix tricks", () => {
  assert.equal(allowedMediaUrl(goodUrl), true);
  for (const url of ["http://v16.tiktokcdn.com/a", "https://tiktokcdn.com.evil.test/a", "https://tiktokcdn.com@127.0.0.1/a", "https://127.0.0.1/a", "https://v16.tiktokcdn.com:8443/a", "https://user:pass@v16.tiktokcdn.com/a", "file:///etc/passwd", "https://www.tiktok.com/a"]) assert.equal(allowedMediaUrl(url), false, url);
});

test("source selection uses only numeric IDs in the stored job", () => {
  assert.equal(selectedPostId(JSON.stringify({ sourceVideos: [{ videoId: id }] })), id);
  assert.equal(selectedPostId(JSON.stringify({ sourceVideos: [{ videoId: "https://evil.test" }] })), null);
  assert.equal(selectedPostId("malformed"), null);
  assert.equal(selectedPostId(null), null);
});

test("public source must match the selected post AND creator", () => {
  const item = { id, author: { uniqueId: handle }, video: { playAddr: goodUrl } };
  assert.deepEqual(parsePostMedia(item, handle, id), { kind: "video", urls: [goodUrl] });
  assert.equal(parsePostMedia(item, "someone.else", id), null);
  assert.equal(parsePostMedia(item, handle, "7628638021260283159"), null);
  assert.equal(parsePostMedia({ ...item, author: {} }, handle, id), null);
  const provider = { code: 0, data: { id, author: { unique_id: handle }, play: goodUrl } };
  assert.deepEqual(parseTikwmMedia(provider, handle, id), { kind: "video", urls: [goodUrl] });
  assert.equal(parseTikwmMedia(provider, "someone.else", id), null);
  assert.equal(parseTikwmMedia({ ...provider, code: -1 }, handle, id), null);
});

test("slideshow chooses opening middle ending without inventing frames", () => {
  const urls = Array.from({ length: 5 }, (_, index) => `https://p16.byteimg.com/${index}.jpeg`);
  assert.deepEqual(sampleImageUrls(urls), [urls[0], urls[2], urls[4]]);
  assert.deepEqual(sampleImageUrls([urls[0]]), [urls[0]]);
  assert.deepEqual(sampleImageUrls(["https://evil.test/a"]), []);
});

test("streaming byte cap works without a content-length header", async () => {
  await assert.rejects(boundedMediaBody(new Response(new Uint8Array(11)), 10), /size limit/);
  assert.equal((await boundedMediaBody(new Response(new Uint8Array(10)), 10)).length, 10);
});

test("media redirects cannot escape the allowlist", async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }); };
  try { await assert.rejects(fetchPublicMedia(goodUrl, "video"), /Unexpected media host/); assert.equal(calls, 1); }
  finally { globalThis.fetch = original; }
});

test("HTML from a CDN is never returned as video", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html>blocked</html>", { headers: { "content-type": "video/mp4" } });
  try { await assert.rejects(fetchPublicMedia(goodUrl, "video"), /not a supported media file/); }
  finally { globalThis.fetch = original; }
});

test("timeline uses inspected opening middle ending and stays within short clips", () => {
  assert.deepEqual([0, 1, 2, 3].map((segment) => sourcePosition(segment, 20)), [0, 0, 10, 17]);
  assert.deepEqual([0, 1, 2, 3].map((segment) => sourcePosition(segment, 1)), [0, 0, 0, 0]);
  for (const duration of [1, 3, 10, 20, 100]) assert.deepEqual(inspectionPositions(duration), [0, 2, 3].map((segment) => sourcePosition(segment, duration)));
  assert.deepEqual(inspectionPositions(10), [0, 5, 7]);
  const script = { hook: "Hook", lines: ["One", "Two", "Three"], cta: "CTA", topic: "Topic", caption: "Caption" };
  assert.deepEqual([0, 1, 2, 3].map((segment) => sceneText(script, segment)), ["Hook", "One", "Two", "Three"]);
});

test("private inspection requires three distinct bounded JPEG positions", () => {
  const frames = ["opening", "middle", "ending"].map((position) => ({ position, jpegBase64: "/9j/AAAA" }));
  assert.equal(privateFramesSchema.safeParse({ mediaKind: "video", frames }).success, true);
  assert.equal(privateFramesSchema.safeParse({ mediaKind: "video", frames: [frames[0], frames[0], frames[0]] }).success, false);
  assert.equal(privateFramesSchema.safeParse({ mediaKind: "video", frames: frames.slice(0, 2) }).success, false);
  assert.equal(privateFramesSchema.safeParse({ mediaKind: "video", frames: [{ ...frames[0], jpegBase64: "A".repeat(160001) }, ...frames.slice(1)] }).success, false);
  assert.equal(privateFramesSchema.safeParse({ mediaKind: "video", frames, arbitraryUrl: "https://evil.test" }).success, false);
});

test("private observations stay explicitly browser-sampled and scripts fit the renderer", () => {
  const result = privateInspectionResult({ opening: "Opening", sequence: "Sequence", visibleText: "", format: "Montage", reusableIdea: "Compare two moments", hook: "A".repeat(200), lines: ["First"], cta: "Try it", caption: "Caption", topic: "Topic" }, "Private source sample");
  assert.equal(result.notes.evidenceSource, "browser-session-sample");
  assert.equal(result.script.hook.length, 100);
  assert.deepEqual(result.script.lines, ["First", "Topic", "Try it"]);
  assert.equal(result.script.sourceSummary, "Private source sample");
});
