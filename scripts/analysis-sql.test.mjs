import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const source = readFileSync(new URL("../app/api/projects/[id]/analyze/route.ts", import.meta.url), "utf8");
const saveSql = [...source.matchAll(/\.prepare\("([^"]+)"\)/g)]
  .find((match) => match[1].startsWith("UPDATE projects SET analysis_json = ? WHERE id = ? AND session_id = ?"))?.[1];
assert.ok(saveSql, "The analysis route must save against the result snapshot");

function project() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE projects (
    id TEXT, session_id TEXT, instagram_url TEXT, metric_source TEXT,
    verified_views INTEGER, reported_views INTEGER, metric_updated_at INTEGER,
    reported_shares INTEGER, meta_insights_json TEXT, analysis_json TEXT
  );
  INSERT INTO projects VALUES ('reel-1', 'creator-1', 'https://www.instagram.com/reel/first/',
    'creator_reported', NULL, 654, 200, 20, NULL, '{"old":true}');`);
  return db;
}

const originalSnapshot = ["reel-1", "creator-1", "https://www.instagram.com/reel/first/", "creator_reported", 654, 200, 20, null];

test("outcome analysis saves for the exact result snapshot", () => {
  const db = project();
  assert.equal(db.prepare(saveSql).run('{"new":true}', ...originalSnapshot).changes, 1);
  assert.equal(db.prepare("SELECT analysis_json FROM projects").get().analysis_json, '{"new":true}');
});

test("outcome analysis cannot attach to a changed Reel, count, or owner", () => {
  for (const change of [
    "UPDATE projects SET instagram_url = 'https://www.instagram.com/reel/second/'",
    "UPDATE projects SET reported_views = 700",
    "UPDATE projects SET reported_shares = 21",
    "UPDATE projects SET metric_updated_at = 300",
    "UPDATE projects SET session_id = 'creator-2'",
    "UPDATE projects SET verified_views = 700, metric_source = 'meta', meta_insights_json = '{}'",
  ]) {
    const db = project();
    db.exec(change);
    assert.equal(db.prepare(saveSql).run('{"stale":true}', ...originalSnapshot).changes, 0, change);
    assert.equal(db.prepare("SELECT analysis_json FROM projects").get().analysis_json, '{"old":true}', change);
  }
});
