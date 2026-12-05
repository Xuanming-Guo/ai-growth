import assert from "node:assert/strict";
import test from "node:test";
import { parseVideoProvenance } from "../lib/prepared-video.ts";

const selected = ["7628638021260283158", "7648246050255359254"];
test("prepared video source IDs must belong to the scanned job", () => {
  assert.deepEqual(parseVideoProvenance("recycled", selected.join(","), selected), { mediaSource: "recycled", sourceVideoIds: selected });
  assert.equal(parseVideoProvenance("recycled", "12345678901234567890", selected), null);
  assert.equal(parseVideoProvenance("recycled", `${selected[0]},${selected[0]}`, selected), null);
  assert.equal(parseVideoProvenance("recycled", "https://www.tiktok.com/@other/video/123", selected), null);
  assert.equal(parseVideoProvenance("recycled", null, selected), null);
});

test("text fallback has no reused source ID", () => {
  assert.deepEqual(parseVideoProvenance("text-only-fallback", null, selected), { mediaSource: "text-only-fallback", sourceVideoIds: [] });
  assert.equal(parseVideoProvenance("text-only-fallback", selected[0], selected), null);
});
