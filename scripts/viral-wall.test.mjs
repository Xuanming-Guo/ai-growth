import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";

const source = readFileSync(new URL("../app/api/agent/viral/route.ts", import.meta.url), "utf8");
const query = source.match(/const viralWallQuery = `([\s\S]*?)`;/)?.[1];

test("viral wall ranks relative breakouts before limiting results and excludes old posts", () => {
  assert.ok(query, "viral wall SQL exists");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE public_tiktok_scans (handle TEXT, requested_at INTEGER, status TEXT);
    CREATE TABLE public_tiktok_posts (handle TEXT, video_id TEXT, caption TEXT, views INTEGER, posted_at INTEGER,
      observed_at INTEGER, analysis_status TEXT, analysis_json TEXT);`);
  const now = Date.now();
  const day = 86_400_000;
  const addScan = db.prepare("INSERT INTO public_tiktok_scans VALUES (?, 1, 'ready')");
  const addPost = db.prepare("INSERT INTO public_tiktok_posts VALUES (?, ?, '', ?, ?, 1, ?, ?)");
  function post(handle, id, views, ageDays, read = false) {
    addPost.run(handle, id, views, now - ageDays * day, read ? "done" : "pending", read ? '{"whyItHooks":"sampled"}' : null);
  }

  for (let index = 0; index < 205; index++) {
    const handle = `large_${index}`;
    addScan.run(handle);
    post(handle, `${handle}_1`, 100_000, 1, true);
    post(handle, `${handle}_2`, 100_000, 2);
    post(handle, `${handle}_3`, 100_000, 3);
  }
  addScan.run("small");
  post("small", "small_1", 100, 1);
  post("small", "small_2", 100, 2);
  post("small", "small_breakout", 1_000, 3, true);
  addScan.run("old");
  post("old", "old_1", 100, 1);
  post("old", "old_2", 100, 2);
  post("old", "old_breakout", 10_000, 45, true);

  const rows = db.prepare(query).all(now - 30 * day, now);
  assert.deepEqual(rows.map((row) => row.videoId), ["small_breakout"]);
  assert.equal(rows[0].usualViews, 100);
  db.close();
});
