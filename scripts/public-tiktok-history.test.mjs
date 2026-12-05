import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { publicHistoryQueueSql, publicHistoryStatus } from "../lib/public-tiktok-history.ts";

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE public_tiktok_scans (handle TEXT PRIMARY KEY, status TEXT, requested_at INTEGER, scanned_at INTEGER,
    listing_finished INTEGER, post_count INTEGER, next_batch_index INTEGER);
    CREATE TABLE public_tiktok_posts (handle TEXT, video_id TEXT, caption TEXT, views INTEGER, posted_at INTEGER, observed_at INTEGER,
    PRIMARY KEY(handle, video_id));`);
  return db;
}

test("worker continues ready partial snapshots and does not repeat finished attempts", () => {
  const db = database();
  const insert = db.prepare("INSERT INTO public_tiktok_scans VALUES (?, ?, 100, 200, ?, ?, ?)");
  insert.run("edge_partial", "ready", 0, 30, 0);
  insert.run("new_queued", "queued", 0, 0, 0);
  insert.run("completed", "ready", 1, 40, 14);
  insert.run("failed_continuation", "ready", 0, 30, 14);
  assert.deepEqual(db.prepare(publicHistoryQueueSql).all().map((row) => row.handle), ["new_queued", "edge_partial"]);
  assert.equal(publicHistoryStatus({ status: "ready", listingFinished: 0, nextBatchIndex: 0, postCount: 30 }), "pending");
  assert.equal(publicHistoryStatus({ status: "ready", listingFinished: 0, nextBatchIndex: 14, postCount: 30 }), "partial");
  assert.equal(publicHistoryStatus({ status: "ready", listingFinished: 1, nextBatchIndex: 14, postCount: 29 }), "complete");
  db.close();
});

test("worker uses the same generation and cannot overwrite a newer profile snapshot", () => {
  const source = readFileSync(new URL("../app/api/agent/public-tiktok/worker/route.ts", import.meta.url), "utf8");
  const sql = source.match(/db\.prepare\(`(INSERT INTO public_tiktok_posts[\s\S]*?)`\)/)?.[1];
  assert.ok(sql);
  const db = database();
  db.exec("INSERT INTO public_tiktok_scans VALUES ('creator', 'ready', 100, 200, 0, 1, 0)");
  db.exec("INSERT INTO public_tiktok_posts VALUES ('creator', '123456789012345', 'original', 100, 1, 100)");
  const write = db.prepare(sql);
  assert.equal(write.run("creator", "123456789012345", "expanded", 120, 1, 100, "creator", 100, 0, "ready").changes, 1);
  assert.equal(write.run("creator", "123456789012345", "expanded", null, 1, 100, "creator", 100, 0, "ready").changes, 1);
  assert.equal(db.prepare("SELECT views FROM public_tiktok_posts").get().views, null, "an unavailable current count must not be presented as a fresh old count");
  db.exec("UPDATE public_tiktok_scans SET requested_at = 300, status = 'queued'");
  assert.equal(write.run("creator", "123456789012345", "stale", 1, 1, 100, "creator", 100, 0, "ready").changes, 0);
  assert.equal(db.prepare("SELECT caption FROM public_tiktok_posts").get().caption, "expanded");
  db.close();
});
