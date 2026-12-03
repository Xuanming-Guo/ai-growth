import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const callbackSource = readFileSync(new URL("../app/api/instagram/callback/route.ts", import.meta.url), "utf8");
const syncSource = readFileSync(new URL("../lib/instagram.ts", import.meta.url), "utf8");

function sql(source, beginning) {
  const statement = source.matchAll(/\.prepare\("([^"]+)"\)/g);
  const found = [...statement].find((match) => match[1].startsWith(beginning));
  assert.ok(found, `Missing SQL statement: ${beginning}`);
  return found[1];
}

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE projects (id TEXT, session_id TEXT, instagram_url TEXT, reported_views INTEGER, verified_views INTEGER,
      meta_insights_json TEXT, meta_media_id TEXT, meta_synced_at INTEGER, metric_source TEXT, metric_updated_at INTEGER, analysis_json TEXT);
    CREATE TABLE project_metrics (project_id TEXT, source TEXT, observed_at INTEGER);
    CREATE TABLE instagram_connections (session_id TEXT, instagram_user_id TEXT);
    INSERT INTO projects VALUES ('reel-1', 'creator-1', 'https://www.instagram.com/reel/old/', 120, 900,
      '{"views":900}', 'media-old', 200, 'meta', 200, '{"old":true}');
    INSERT INTO project_metrics VALUES ('reel-1', 'creator_reported', 100), ('reel-1', 'meta', 200);
    INSERT INTO instagram_connections VALUES ('creator-1', 'account-new');
  `);
  return db;
}

test("switching Instagram accounts removes old verification and preserves creator reports", () => {
  const db = database();
  db.prepare(sql(callbackSource, "UPDATE projects SET verified_views = NULL")).run("creator-1");
  db.prepare(sql(callbackSource, "DELETE FROM project_metrics WHERE source = 'meta'")).run("creator-1");
  const row = db.prepare("SELECT * FROM projects WHERE id = 'reel-1'").get();
  assert.equal(row.verified_views, null);
  assert.equal(row.meta_insights_json, null);
  assert.equal(row.meta_media_id, null);
  assert.equal(row.meta_synced_at, null);
  assert.equal(row.metric_source, "creator_reported");
  assert.equal(row.metric_updated_at, 100);
  assert.equal(row.analysis_json, null);
  assert.deepEqual(db.prepare("SELECT source FROM project_metrics").all().map((item) => item.source), ["creator_reported"]);
});

test("an in-flight sync cannot cache or verify media after account or Reel changes", () => {
  const db = database();
  const pending = db.prepare(sql(syncSource, "UPDATE projects SET meta_media_id = ?, meta_synced_at = ?"));
  const verified = db.prepare(sql(syncSource, "UPDATE projects SET meta_media_id = ?, verified_views = ?"));
  assert.equal(pending.run("stale-media", 300, "reel-1", "creator-1", "https://www.instagram.com/reel/old/", "creator-1", "account-old").changes, 0);
  assert.equal(pending.run("stale-media", 300, "reel-1", "creator-1", "https://www.instagram.com/reel/other/", "creator-1", "account-new").changes, 0);
  assert.equal(verified.run("stale-media", 1000, "{}", 300, 1, 300, 1, "{}", "reel-1", "creator-1", "https://www.instagram.com/reel/old/", "creator-1", "account-old").changes, 0);
  assert.equal(db.prepare("SELECT verified_views FROM projects WHERE id = 'reel-1'").get().verified_views, 900);
  assert.equal(pending.run("current-media", 300, "reel-1", "creator-1", "https://www.instagram.com/reel/old/", "creator-1", "account-new").changes, 1);
  assert.equal(db.prepare("SELECT meta_media_id FROM projects WHERE id = 'reel-1'").get().meta_media_id, "current-media");
});

test("unchanged Instagram insights keep the existing analysis and result timestamp", () => {
  const db = database();
  const verified = db.prepare(sql(syncSource, "UPDATE projects SET meta_media_id = ?, verified_views = ?"));
  assert.equal(verified.run("media-old", 900, '{"views":900}', 300, 0, 300, 0, null, "reel-1", "creator-1", "https://www.instagram.com/reel/old/", "creator-1", "account-new").changes, 1);
  const unchanged = db.prepare("SELECT analysis_json, metric_updated_at, meta_synced_at FROM projects WHERE id = 'reel-1'").get();
  assert.equal(unchanged.analysis_json, '{"old":true}');
  assert.equal(unchanged.metric_updated_at, 200);
  assert.equal(unchanged.meta_synced_at, 300);
  assert.equal(verified.run("media-old", 1000, '{"views":1000}', 400, 1, 400, 1, '{"new":true}', "reel-1", "creator-1", "https://www.instagram.com/reel/old/", "creator-1", "account-new").changes, 1);
  const changed = db.prepare("SELECT analysis_json, metric_updated_at FROM projects WHERE id = 'reel-1'").get();
  assert.equal(changed.analysis_json, '{"new":true}');
  assert.equal(changed.metric_updated_at, 400);
});
