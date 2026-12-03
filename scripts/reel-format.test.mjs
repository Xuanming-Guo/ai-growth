import assert from "node:assert/strict";
import test from "node:test";
import { inspectReelFormat } from "../lib/reel-format.ts";

const fourcc = (value) => Uint8Array.from(value, (character) => character.charCodeAt(0));
const uint32 = (value) => Uint8Array.of(value >>> 24, value >>> 16 & 255, value >>> 8 & 255, value & 255);
const box = (type, ...parts) => {
  const size = 8 + parts.reduce((total, part) => total + part.length, 0);
  const bytes = new Uint8Array(size);
  bytes.set(uint32(size)); bytes.set(fourcc(type), 4);
  let offset = 8;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
};
const track = (codec) => box("trak", box("mdia", box("minf", box("stbl", box("stsd", new Uint8Array(4), uint32(1), box(codec, new Uint8Array(8)))))));
const mp4 = (video, audio) => new Blob([box("ftyp", fourcc("isom")), box("moov", track(video), track(audio))], { type: "video/mp4" });

test("recognises MP4 with H.264 or HEVC video and AAC audio", async () => {
  assert.equal((await inspectReelFormat(mp4("avc1", "mp4a"))).hasReelCodecs, true);
  assert.equal((await inspectReelFormat(mp4("hvc1", "mp4a"))).hasReelCodecs, true);
});

test("does not mark WebM or an MP4 with another audio codec as a published Reel format", async () => {
  assert.equal((await inspectReelFormat(new Blob(["webm"], { type: "video/webm" }))).hasReelCodecs, false);
  assert.equal((await inspectReelFormat(mp4("avc1", "Opus"))).hasReelCodecs, false);
  assert.equal((await inspectReelFormat(new Blob(["broken"], { type: "video/mp4" }))).hasReelCodecs, false);
});
