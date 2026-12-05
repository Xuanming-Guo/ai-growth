import assert from "node:assert/strict";
import test from "node:test";
import { selectedCampaignSource } from "../lib/campaign-video.ts";

const posts = [{ videoId: "7628638021260283158", inspected: true }];
test("campaign video can select only inspected creator footage", () => {
  assert.equal(selectedCampaignSource(posts[0].videoId, posts), posts[0]);
  assert.equal(selectedCampaignSource("", posts), null);
  assert.equal(selectedCampaignSource("7648246050255359254", posts), undefined);
});
