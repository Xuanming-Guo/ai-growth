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
      observed_at INTEGER, analysis_attempts INTEGER, analysis_status TEXT, analyzed_at INTEGER, analysis_json TEXT);
    CREATE TABLE prepared_videos (session_id TEXT, handle TEXT, scan_requested_at INTEGER, status TEXT, media_source TEXT);`);
  for (const handle of ["creator_a", "creator_b", "recent_unclaimed"]) {
    db.prepare("INSERT INTO public_tiktok_scans VALUES (?, ?, 'ready')").run(handle, handle === "recent_unclaimed" ? 200 : 100);
    for (let index = 0; index < 7; index++) db.prepare("INSERT INTO public_tiktok_posts VALUES (?, ?, '', ?, ?, ?, 0, 'pending', NULL, NULL)")
      .run(handle, `${handle}_${index}`, 1000 - index, index, handle === "recent_unclaimed" ? 200 : 100);
  }
  for (const handle of ["creator_a", "creator_b"]) db.prepare("INSERT INTO prepared_videos VALUES (?, ?, 100, 'inspecting', NULL)").run(handle, handle);
  const results = db.prepare(query[1]).all(Date.now() - 600_000);
  assert.deepEqual(results.slice(0, 2).map((row) => row.handle).sort(), ["creator_a", "creator_b"]);
  assert.equal(results[0].videoId, `${results[0].handle}_0`);
  assert.equal(results[1].videoId, `${results[1].handle}_0`);
  db.close();
});

test("visual queue re-reads an account's top posts that predate the deep read", () => {
  const source = readFileSync(new URL("../app/api/agent/public-tiktok/visual/worker/route.ts", import.meta.url), "utf8");
  const query = source.match(/db\.prepare\(`(WITH candidates AS \([\s\S]*?LIMIT 6)`\)\.bind/);
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE public_tiktok_scans (handle TEXT, requested_at INTEGER, status TEXT);
    CREATE TABLE public_tiktok_posts (handle TEXT, video_id TEXT, caption TEXT, views INTEGER, posted_at INTEGER,
      observed_at INTEGER, analysis_attempts INTEGER, analysis_status TEXT, analyzed_at INTEGER, analysis_json TEXT);
    CREATE TABLE prepared_videos (session_id TEXT, handle TEXT, scan_requested_at INTEGER, status TEXT, media_source TEXT);`);
  db.prepare("INSERT INTO public_tiktok_scans VALUES ('star', 100, 'ready')").run();
  const add = db.prepare("INSERT INTO public_tiktok_posts VALUES ('star', ?, '', ?, 0, 100, ?, 'done', 1, ?)");
  add.run("old_read_top", 9000, 1, '{"opening":"x"}');
  add.run("deep_read_top", 8000, 1, '{"whatPeopleSay":"x"}');
  add.run("old_read_used_up", 7000, 4, '{"opening":"x"}');
  for (let index = 0; index < 5; index++) add.run(`old_read_low_${index}`, 100 - index, 1, '{"opening":"x"}');
  const ids = db.prepare(query[1]).all(Date.now()).map((row) => row.videoId);
  assert.equal(ids[0], "old_read_top");
  assert.ok(!ids.includes("deep_read_top"), "posts with a deep read are not repeated");
  assert.ok(!ids.includes("old_read_used_up"), "upgrades stop after the extra attempt");
  assert.ok(ids.length <= 4, "upgrades only cover each account's top four");
  db.close();
});
