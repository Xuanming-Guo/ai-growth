import assert from "node:assert/strict";
import test from "node:test";
import { canonicalTiktokVideo, tikwmViews, viewReading } from "../lib/tiktok-watch.ts";

test("accepts only canonical public TikTok video links", () => {
  assert.deepEqual(canonicalTiktokVideo("https://m.tiktok.com/@gymshark/video/7711444829846179094?share=1"), {
    url: "https://www.tiktok.com/@gymshark/video/7711444829846179094", creator: "@gymshark",
  });
  for (const url of ["https://evil.example/@gymshark/video/7711444829846179094", "http://www.tiktok.com/@gymshark/video/7711444829846179094", "https://www.tiktok.com/other", "https://www.tiktok.com.evil.example/@gymshark/video/7711444829846179094"]) {
    assert.equal(canonicalTiktokVideo(url), null);
  }
});

test("accepts exact readings only for the requested video", () => {
  assert.equal(tikwmViews({ code: 0, data: { id: "7711444829846179094", play_count: 33465 } }, "7711444829846179094"), 33465);
  assert.equal(tikwmViews({ code: 0, data: { id: "other", play_count: 33465 } }, "7711444829846179094"), null);
  assert.equal(tikwmViews({ code: -1, data: { id: "7711444829846179094", play_count: 33465 } }, "7711444829846179094"), null);
  assert.equal(viewReading(-1), null);
  assert.equal(viewReading(1.5), null);
});
