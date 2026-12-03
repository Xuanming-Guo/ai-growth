import { database, safeId } from "@/lib/server";
import { projectOwner } from "@/lib/auth";
import { encryptInstagramToken, exchangeInstagramCode, instagramProfile, syncInstagramProject } from "@/lib/instagram";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const stored = request.headers.get("cookie")?.match(/(?:^|;\s*)sw_ig_state=([a-f0-9.-]+)(?:;|$)/)?.[1];
  const projectId = state.split(".")[1] || "";
  if (!stored || state !== stored || !safeId(projectId)) return new Response("Instagram connection expired. Return to your Reel and try again.", { status: 400 });
  const visitor = await projectOwner(request);
  if (visitor.cookie && !visitor.account) return new Response("Sign in or open the Reel in the browser where you made it.", { status: 403 });
  const owned = await database().prepare("SELECT id FROM projects WHERE id = ? AND session_id = ?").bind(projectId, visitor.id).first();
  if (!owned) return new Response("Reel not found.", { status: 403 });
  const headers = new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer" });
  headers.set("set-cookie", "sw_ig_state=; Path=/api/instagram; HttpOnly; SameSite=Lax; Max-Age=0; Secure");
  if (url.searchParams.has("error")) {
    headers.set("location", `/reel/${projectId}?instagram=denied`);
    return new Response(null, { status: 302, headers });
  }
  const code = url.searchParams.get("code")?.replace(/#_$/, "") || "";
  if (!code || code.length > 500) return new Response("Instagram did not return an authorization code.", { status: 400, headers });
  try {
    const exchanged = await exchangeInstagramCode(code);
    const profile = await instagramProfile(exchanged.token);
    const now = Date.now();
    const db = database();
    const prior = await db.prepare("SELECT instagram_user_id AS userId FROM instagram_connections WHERE session_id = ?").bind(visitor.id).first<{ userId: string }>();
    const statements = [db.prepare("INSERT INTO instagram_connections (session_id, instagram_user_id, username, token_cipher, token_expires_at, connected_at, token_refreshed_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET instagram_user_id = excluded.instagram_user_id, username = excluded.username, token_cipher = excluded.token_cipher, token_expires_at = excluded.token_expires_at, connected_at = excluded.connected_at, token_refreshed_at = excluded.token_refreshed_at")
      .bind(visitor.id, profile.userId, profile.username, await encryptInstagramToken(exchanged.token), exchanged.expiresAt, now, now)];
    if (prior?.userId !== profile.userId) {
      // A new account must not inherit verification, insights or a media ID from
      // another account. Creator-reported observations remain available.
      statements.push(db.prepare("UPDATE projects SET verified_views = NULL, meta_insights_json = NULL, meta_media_id = NULL, meta_synced_at = NULL, metric_source = CASE WHEN reported_views IS NULL THEN 'none' ELSE 'creator_reported' END, metric_updated_at = CASE WHEN reported_views IS NULL THEN NULL ELSE (SELECT MAX(observed_at) FROM project_metrics WHERE project_id = projects.id AND source = 'creator_reported') END, analysis_json = NULL WHERE session_id = ? AND (verified_views IS NOT NULL OR meta_insights_json IS NOT NULL OR meta_media_id IS NOT NULL OR meta_synced_at IS NOT NULL OR metric_source = 'meta')")
        .bind(visitor.id));
      statements.push(db.prepare("DELETE FROM project_metrics WHERE source = 'meta' AND project_id IN (SELECT id FROM projects WHERE session_id = ?)")
        .bind(visitor.id));
    } else {
      statements.push(db.prepare("UPDATE projects SET meta_synced_at = NULL WHERE session_id = ?").bind(visitor.id));
    }
    await db.batch(statements);
    const synced = await syncInstagramProject(projectId, visitor.id).catch(() => null);
    headers.set("location", `/reel/${projectId}?instagram=${synced?.status === "verified" ? "verified" : "connected"}`);
    return new Response(null, { status: 302, headers });
  } catch {
    headers.set("location", `/reel/${projectId}?instagram=failed`);
    return new Response(null, { status: 302, headers });
  }
}
