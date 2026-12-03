import assert from "node:assert/strict";
import test from "node:test";
import { withTimeout } from "../lib/timeout.ts";

test("media startup returns promptly when a browser promise never settles", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, "Media stalled"), /Media stalled/);
});

test("a completed media operation is not delayed by its timeout", async () => {
  assert.equal(await withTimeout(Promise.resolve("ready"), 100, "Media stalled"), "ready");
});
