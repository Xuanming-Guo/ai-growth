import { env } from "cloudflare:workers";
import { apiJson, bucket, database, safeId, sameOrigin } from "@/lib/server";
import { projectOwner } from "@/lib/auth";
import { starterOutcomeAnalysis } from "@/lib/learning";
import { storyboardSchema } from "@/lib/storyboard";

function reelUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !["instagram.com", "www.instagram.com"].includes(url.hostname) || !/^\/reel\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return null;
    return `https://www.instagram.com${url.pathname.replace(/\/?$/, "/")}`;
  } catch { return null; }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  const visitor = await projectOwner(request);
  const row = await database().prepare("SELECT id, session_id AS sessionId, name, email, goal, title, caption, storyboard_json AS storyboardJson, edit_json AS editJson, instagram_url AS instagramUrl, reported_views AS reportedViews, reported_shares AS reportedShares, verified_views AS verifiedViews, COALESCE(verified_views, reported_views) AS viewCount, metric_source AS metricSource, metric_updated_at AS metricUpdatedAt, meta_insights_json AS metaInsightsJson, meta_synced_at AS metaSyncedAt, analysis_json AS analysisJson, created_at AS createdAt FROM projects WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!row || row.sessionId !== visitor.id) return apiJson({ error: "Open this Reel in the browser where you made it." }, 403);
  return apiJson({ project: { ...row, sessionId: undefined, storyboard: JSON.parse(String(row.storyboardJson)), edit: JSON.parse(String(row.editJson)), metaInsights: row.metaInsightsJson ? JSON.parse(String(row.metaInsightsJson)) : null, analysis: row.analysisJson ? JSON.parse(String(row.analysisJson)) : null, storyboardJson: undefined, editJson: undefined, metaInsightsJson: undefined, analysisJson: undefined } });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  const body = await request.json().catch(() => null) as { instagramUrl?: unknown; reportedViews?: unknown; reportedShares?: unknown } | null;
  const url = reelUrl(body?.instagramUrl);
  const views = body?.reportedViews;
  const shares = body?.reportedShares;
  if (!url) return apiJson({ error: "Paste the public link to your Instagram Reel." }, 400);
  if (views !== null && views !== undefined && (typeof views !== "number" || !Number.isInteger(views) || views < 0 || views > 1_000_000_000)) return apiJson({ error: "Enter a valid view count or leave it blank." }, 400);
  if (shares !== null && shares !== undefined && (typeof shares !== "number" || !Number.isInteger(shares) || shares < 0 || shares > 1_000_000_000)) return apiJson({ error: "Enter a valid share count or leave it blank." }, 400);
  if (typeof shares === "number" && typeof views !== "number") return apiJson({ error: "Add a view count before adding shares." }, 400);
  const visitor = await projectOwner(request);
  const db = database();
  const previous = await db.prepare("SELECT instagram_url AS instagramUrl, published_at AS publishedAt, reported_views AS reportedViews, reported_shares AS reportedShares, verified_views AS verifiedViews, meta_media_id AS metaMediaId, meta_insights_json AS metaInsightsJson, meta_synced_at AS metaSyncedAt, metric_updated_at AS metricUpdatedAt, analysis_json AS analysisJson, storyboard_json AS storyboardJson FROM projects WHERE id = ? AND session_id = ?")
    .bind(id, visitor.id).first<{ instagramUrl: string | null; publishedAt: number | null; reportedViews: number | null; reportedShares: number | null; verifiedViews: number | null; metaMediaId: string | null; metaInsightsJson: string | null; metaSyncedAt: number | null; metricUpdatedAt: number | null; analysisJson: string | null; storyboardJson: string }>();
  if (!previous) return apiJson({ error: "Only the creator can update this Reel." }, 403);
  const sameReel = previous.instagramUrl === url;
  const reportedShares = shares === undefined && sameReel ? previous.reportedShares : shares ?? null;
  const verifiedViews = sameReel ? previous.verifiedViews : null;
  const metricsChanged = !sameReel || previous.reportedViews !== (views ?? null) || previous.reportedShares !== reportedShares;
  const source = verifiedViews !== null ? "meta" : views === null || views === undefined ? "none" : "creator_reported";
  const replaceAnalysis = verifiedViews === null && (metricsChanged || !previous.analysisJson);
  const analysis = typeof views !== "number" ? null : replaceAnalysis ? JSON.stringify(starterOutcomeAnalysis({
    storyboard: storyboardSchema.parse(JSON.parse(previous.storyboardJson)),
    views,
    shares: reportedShares,
    source: "creator_reported",
  })) : null;
  const now = Date.now();
  const replaceMetricTimestamp = verifiedViews === null && (metricsChanged || previous.metricUpdatedAt === null);
  const statements = [];
  if (!sameReel) statements.push(db.prepare("DELETE FROM project_metrics WHERE project_id = ?").bind(id));
  statements.push(db.prepare("UPDATE projects SET instagram_url = ?, published_at = ?, reported_views = ?, reported_shares = ?, verified_views = ?, meta_media_id = ?, meta_insights_json = ?, meta_synced_at = ?, metric_source = ?, metric_updated_at = CASE WHEN ? = 1 THEN ? ELSE metric_updated_at END, analysis_json = CASE WHEN ? = 1 THEN ? ELSE analysis_json END WHERE id = ? AND session_id = ?")
    .bind(url, sameReel ? previous.publishedAt ?? now : now, views ?? null, reportedShares, verifiedViews, sameReel ? previous.metaMediaId : null, sameReel ? previous.metaInsightsJson : null, sameReel ? previous.metaSyncedAt : null, source, Number(replaceMetricTimestamp), typeof views === "number" ? now : null, Number(replaceAnalysis), analysis, id, visitor.id));
  if (typeof views === "number" && metricsChanged) {
    statements.push(db.prepare("INSERT INTO project_metrics (id, project_id, source, views, shares, observed_at) VALUES (?, ?, 'creator_reported', ?, ?, ?)")
      .bind(crypto.randomUUID(), id, views, reportedShares, now));
  }
  await db.batch(statements);
  return apiJson({ ok: true, instagramUrl: url, reportedViews: views ?? null, reportedShares, verifiedViews, metricSource: source, analysisNeedsRefresh: Boolean(env.ANTHROPIC_API_KEY?.trim() && typeof views === "number" && verifiedViews === null && metricsChanged) });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  const visitor = await projectOwner(request);
  const db = database();
  const row = await db.prepare("SELECT video_key AS videoKey, thumbnail_key AS thumbnailKey FROM projects WHERE id = ? AND session_id = ?").bind(id, visitor.id).first<{ videoKey: string; thumbnailKey: string | null }>();
  if (!row) return apiJson({ error: "Only the creator can delete this Reel." }, 403);
  if (row.thumbnailKey) await bucket().delete(row.thumbnailKey);
  await bucket().delete(row.videoKey);
  await db.batch([
    db.prepare("DELETE FROM project_metrics WHERE project_id = ?").bind(id),
    db.prepare("DELETE FROM projects WHERE id = ? AND session_id = ?").bind(id, visitor.id),
  ]);
  return apiJson({ ok: true });
}
