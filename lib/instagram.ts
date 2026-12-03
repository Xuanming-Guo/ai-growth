import { env } from "cloudflare:workers";
import { database } from "@/lib/server";
import { parseInsight, shortcodeFromReelUrl } from "@/lib/instagram-data";
import { decryptToken, encryptToken } from "@/lib/instagram-crypto";
import { starterOutcomeAnalysis } from "@/lib/learning";
import { storyboardSchema } from "@/lib/storyboard";

const GRAPH = "https://graph.instagram.com/v27.0";

export type InstagramInsights = {
  views: number;
  reach: number | null;
  likes: number | null;
  shares: number | null;
  saved: number | null;
  skipRate: number | null;
};

type Connection = {
  sessionId: string;
  instagramUserId: string;
  username: string;
  tokenCipher: string;
  tokenExpiresAt: number;
  tokenRefreshedAt: number;
};

export function instagramConfigured(): boolean {
  return Boolean(env.INSTAGRAM_APP_ID && env.INSTAGRAM_APP_SECRET && env.INSTAGRAM_REDIRECT_URI);
}

export async function encryptInstagramToken(token: string): Promise<string> {
  if (!env.INSTAGRAM_APP_SECRET) throw new Error("Instagram is not configured.");
  return encryptToken(token, env.INSTAGRAM_APP_SECRET);
}

async function decryptInstagramToken(cipher: string): Promise<string> {
  if (!env.INSTAGRAM_APP_SECRET) throw new Error("Instagram is not configured.");
  return decryptToken(cipher, env.INSTAGRAM_APP_SECRET);
}

async function jsonRequest(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object") {
    if (response.status === 400 || response.status === 401 || response.status === 403) throw new Error("Instagram access was denied or expired. Reconnect your account.");
    throw new Error("Instagram metrics are temporarily unavailable.");
  }
  return body as Record<string, unknown>;
}

async function graphGet(path: string, params: Record<string, string>, token: string): Promise<Record<string, unknown>> {
  const url = new URL(GRAPH + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("access_token", token);
  return jsonRequest(url.toString());
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  return record(value) || (Array.isArray(value) ? record(value[0]) : null);
}

export async function exchangeInstagramCode(code: string): Promise<{ token: string; expiresAt: number }> {
  if (!instagramConfigured()) throw new Error("Instagram is not configured.");
  const form = new FormData();
  form.set("client_id", env.INSTAGRAM_APP_ID!);
  form.set("client_secret", env.INSTAGRAM_APP_SECRET!);
  form.set("grant_type", "authorization_code");
  form.set("redirect_uri", env.INSTAGRAM_REDIRECT_URI!);
  form.set("code", code);
  const shortResponse = await jsonRequest("https://api.instagram.com/oauth/access_token", { method: "POST", body: form });
  const short = firstRecord(shortResponse.data) || shortResponse;
  const shortToken = typeof short?.access_token === "string" ? short.access_token : null;
  if (!shortToken) throw new Error("Instagram did not return an account.");
  const url = new URL("https://graph.instagram.com/access_token");
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", env.INSTAGRAM_APP_SECRET!);
  url.searchParams.set("access_token", shortToken);
  const long = await jsonRequest(url.toString());
  if (typeof long.access_token !== "string" || typeof long.expires_in !== "number") throw new Error("Instagram did not return a long-lived connection.");
  return { token: long.access_token, expiresAt: Date.now() + long.expires_in * 1000 };
}

export async function instagramProfile(token: string): Promise<{ userId: string; username: string }> {
  const data = await graphGet("/me", { fields: "user_id,username" }, token);
  const profile = firstRecord(data.data) || data;
  const userId = profile.user_id ?? profile.id;
  if ((typeof userId !== "string" && typeof userId !== "number") || typeof profile.username !== "string") throw new Error("Instagram did not return a professional account.");
  return { userId: String(userId), username: profile.username };
}

async function connectionToken(connection: Connection): Promise<string> {
  let token = await decryptInstagramToken(connection.tokenCipher);
  if (connection.tokenExpiresAt <= Date.now()) throw new Error("Your Instagram connection expired. Reconnect it.");
  if (connection.tokenExpiresAt > Date.now() + 7 * 86_400_000 || connection.tokenRefreshedAt > Date.now() - 86_400_000) return token;
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  try {
    const refreshed = await jsonRequest(url.toString());
    if (typeof refreshed.access_token !== "string" || typeof refreshed.expires_in !== "number") return token;
    token = refreshed.access_token;
    await database().prepare("UPDATE instagram_connections SET token_cipher = ?, token_expires_at = ?, token_refreshed_at = ? WHERE session_id = ?")
      .bind(await encryptInstagramToken(token), Date.now() + refreshed.expires_in * 1000, Date.now(), connection.sessionId).run();
  } catch { /* The existing token is still valid. Retry refresh on a later visit. */ }
  return token;
}

async function findOwnedMedia(userId: string, shortcode: string, token: string): Promise<string | null> {
  if (!/^\d+$/.test(userId)) throw new Error("Reconnect Instagram to refresh your account.");
  let after = "";
  for (let page = 0; page < 5; page++) {
    const params: Record<string, string> = { fields: "id,permalink,shortcode,media_type", limit: "100" };
    if (after) params.after = after;
    const response = await graphGet(`/${userId}/media`, params, token);
    const media = Array.isArray(response.data) ? response.data : [];
    for (const item of media) {
      const row = record(item);
      if (!row || typeof row.id !== "string") continue;
      if (row.shortcode === shortcode || (typeof row.permalink === "string" && shortcodeFromReelUrl(row.permalink) === shortcode)) return row.id;
    }
    const cursor = record(record(response.paging)?.cursors)?.after;
    if (typeof cursor !== "string" || !cursor || cursor === after) break;
    after = cursor;
  }
  return null;
}

async function insight(mediaId: string, name: string, token: string): Promise<number | null> {
  const data = await graphGet(`/${mediaId}/insights`, { metric: name }, token);
  return parseInsight(data, name);
}

export async function getInstagramConnection(sessionId: string): Promise<Connection | null> {
  return database().prepare("SELECT session_id AS sessionId, instagram_user_id AS instagramUserId, username, token_cipher AS tokenCipher, token_expires_at AS tokenExpiresAt, token_refreshed_at AS tokenRefreshedAt FROM instagram_connections WHERE session_id = ?")
    .bind(sessionId).first<Connection>();
}

export async function syncInstagramProject(projectId: string, sessionId: string): Promise<{ status: "verified" | "pending"; insights: InstagramInsights | null }> {
  const db = database();
  const project = await db.prepare("SELECT instagram_url AS instagramUrl, verified_views AS verifiedViews, meta_media_id AS metaMediaId, meta_synced_at AS metaSyncedAt, meta_insights_json AS metaInsightsJson, storyboard_json AS storyboardJson FROM projects WHERE id = ? AND session_id = ?")
    .bind(projectId, sessionId).first<{ instagramUrl: string | null; verifiedViews: number | null; metaMediaId: string | null; metaSyncedAt: number | null; metaInsightsJson: string | null; storyboardJson: string }>();
  if (!project) throw new Error("Only the creator can sync this Reel.");
  const shortcode = project.instagramUrl && shortcodeFromReelUrl(project.instagramUrl);
  if (!shortcode) throw new Error("Add your published Instagram Reel link first.");
  const connection = await getInstagramConnection(sessionId);
  if (!connection) throw new Error("Connect your professional Instagram account first.");
  if (project.metaSyncedAt && project.metaSyncedAt > Date.now() - 15 * 60_000) {
    return { status: project.metaInsightsJson ? "verified" : "pending", insights: project.metaInsightsJson ? JSON.parse(project.metaInsightsJson) as InstagramInsights : null };
  }
  const now = Date.now();
  const claimed = await db.prepare("UPDATE projects SET meta_synced_at = ? WHERE id = ? AND session_id = ? AND (meta_synced_at IS NULL OR meta_synced_at < ?)")
    .bind(now, projectId, sessionId, now - 15 * 60_000).run();
  if (!claimed.meta.changes) return { status: project.metaInsightsJson ? "verified" : "pending", insights: project.metaInsightsJson ? JSON.parse(project.metaInsightsJson) as InstagramInsights : null };
  try {
    const token = await connectionToken(connection);
    const mediaId = project.metaMediaId || await findOwnedMedia(connection.instagramUserId, shortcode, token);
    if (!mediaId || !/^\d+$/.test(mediaId)) throw new Error("This Reel was not found among the connected account's recent posts.");
    const views = await insight(mediaId, "views", token);
    if (views === null) {
      const pending = await db.prepare("UPDATE projects SET meta_media_id = ?, meta_synced_at = ? WHERE id = ? AND session_id = ? AND instagram_url = ? AND EXISTS (SELECT 1 FROM instagram_connections WHERE session_id = ? AND instagram_user_id = ?)")
        .bind(mediaId, now, projectId, sessionId, project.instagramUrl, sessionId, connection.instagramUserId).run();
      if (!pending.meta.changes) throw new Error("Your Instagram connection or Reel link changed. Try syncing again.");
      return { status: project.metaInsightsJson ? "verified" : "pending", insights: project.metaInsightsJson ? JSON.parse(project.metaInsightsJson) as InstagramInsights : null };
    }
    const names = ["reach", "likes", "shares", "saved", "reels_skip_rate"] as const;
    const optional = await Promise.allSettled(names.map((name) => insight(mediaId, name, token)));
    const values = Object.fromEntries(names.map((name, index) => [name, optional[index].status === "fulfilled" ? optional[index].value : null])) as Record<typeof names[number], number | null>;
    const insights: InstagramInsights = { views, reach: values.reach, likes: values.likes, shares: values.shares, saved: values.saved,
      skipRate: values.reels_skip_rate !== null && values.reels_skip_rate <= 100 ? values.reels_skip_rate : null };
    const insightsJson = JSON.stringify(insights);
    const metricsChanged = project.verifiedViews !== views || project.metaInsightsJson !== insightsJson;
    const analysis = metricsChanged ? starterOutcomeAnalysis({
      storyboard: storyboardSchema.parse(JSON.parse(project.storyboardJson)),
      views,
      shares: insights.shares,
      source: "meta",
      skipRate: insights.skipRate,
    }) : null;
    const statements = [db.prepare("UPDATE projects SET meta_media_id = ?, verified_views = ?, meta_insights_json = ?, meta_synced_at = ?, metric_source = 'meta', metric_updated_at = CASE WHEN ? = 1 THEN ? ELSE metric_updated_at END, analysis_json = CASE WHEN ? = 1 THEN ? ELSE analysis_json END WHERE id = ? AND session_id = ? AND instagram_url = ? AND EXISTS (SELECT 1 FROM instagram_connections WHERE session_id = ? AND instagram_user_id = ?)")
      .bind(mediaId, views, insightsJson, now, Number(metricsChanged), now, Number(metricsChanged), analysis ? JSON.stringify(analysis) : null, projectId, sessionId, project.instagramUrl, sessionId, connection.instagramUserId)];
    if (metricsChanged) {
      statements.push(db.prepare("INSERT INTO project_metrics (id, project_id, source, views, shares, observed_at) SELECT ?, id, 'meta', ?, ?, ? FROM projects WHERE id = ? AND session_id = ? AND instagram_url = ? AND verified_views = ? AND EXISTS (SELECT 1 FROM instagram_connections WHERE session_id = ? AND instagram_user_id = ?)")
        .bind(crypto.randomUUID(), views, insights.shares, now, projectId, sessionId, project.instagramUrl, views, sessionId, connection.instagramUserId));
    }
    const written = await db.batch(statements);
    if (!written[0].meta.changes) throw new Error("Your Instagram connection or Reel link changed. Try syncing again.");
    return { status: "verified", insights };
  } catch (error) {
    // A failed request should be retryable immediately; only successful reads
    // (including a pending insight) should start the 15-minute refresh window.
    await db.prepare("UPDATE projects SET meta_synced_at = NULL WHERE id = ? AND session_id = ? AND meta_synced_at = ?")
      .bind(projectId, sessionId, now).run().catch(() => {});
    throw error;
  }
}
