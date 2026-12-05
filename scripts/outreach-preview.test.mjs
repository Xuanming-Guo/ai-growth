import assert from "node:assert/strict";
import test from "node:test";
import { protectOutreachDraft } from "../lib/outreach-preview.ts";

test("unpaid responses contain only the first six lines and no full draft field", () => {
  const full = ["Subject: A paid idea", "", "Hi team,", "", "I create useful videos.", "", "The tailored concept is the paid part.", "Thanks"].join("\n");
  const locked = protectOutreachDraft(full, false);
  assert.equal(locked.draftLocked, true);
  assert.equal(locked.draftPreview, full.split("\n").slice(0, 6).join("\n"));
  assert.equal("draft" in locked, false);
  assert.equal(JSON.stringify(locked).includes("tailored concept"), false);
  assert.equal(protectOutreachDraft(full, true).draft, full);
});

test("a short draft never leaks in full through the preview", () => {
  const full = "A short one-line application";
  const locked = protectOutreachDraft(full, false);
  assert.ok(locked.draftPreview.length < full.length);
  assert.equal("draft" in locked, false);
});
