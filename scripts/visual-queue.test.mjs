import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";

test("visual queue gives waiting creators a turn before repeat posts", () => {
  const source = readFileSync(new URL("../app/api/agent/public-tiktok/visual/worker/route.ts", import.meta.url), "utf8");
  const query = source.match(/db\.prepare\(`(WITH candidates AS \([\s\S]*?LIMIT 6)`\)\.bind/);
  assert.ok(query, "visual queue SQL exists");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE public_tiktok_scans (handle TEXT, requested_at INTEGER, status TEXT);
    CREATE TABLE public_tiktok_posts (handle TEXT, video_id TEXT, caption TEXT, views INTEGER, posted_at INTEGER,
      observed_at INTEGER, analysis_attempts INTEGER, analysis_status TEXT, analyzed_at INTEGER);
    CREATE TABLE prepared_videos (session_id TEXT, handle TEXT, scan_requested_at INTEGER, status TEXT, media_source TEXT);`);
  for (const handle of ["creator_a", "creator_b", "recent_unclaimed"]) {
    db.prepare("INSERT INTO public_tiktok_scans VALUES (?, ?, 'ready')").run(handle, handle === "recent_unclaimed" ? 200 : 100);
    for (let index = 0; index < 7; index++) db.prepare("INSERT INTO public_tiktok_posts VALUES (?, ?, '', ?, ?, ?, 0, 'pending', NULL)")
      .run(handle, `${handle}_${index}`, 1000 - index, index, handle === "recent_unclaimed" ? 200 : 100);
  }
  for (const handle of ["creator_a", "creator_b"]) db.prepare("INSERT INTO prepared_videos VALUES (?, ?, 100, 'inspecting', NULL)").run(handle, handle);
  const results = db.prepare(query[1]).all(Date.now() - 600_000);
  assert.deepEqual(results.slice(0, 2).map((row) => row.handle).sort(), ["creator_a", "creator_b"]);
  assert.equal(results[0].videoId, `${results[0].handle}_0`);
  assert.equal(results[1].videoId, `${results[1].handle}_0`);
  db.close();
});
