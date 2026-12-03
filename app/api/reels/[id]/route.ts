import { apiJson, database, safeId } from "@/lib/server";
import { projectOwner } from "@/lib/auth";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  const db = database();
  const row = await db.prepare("SELECT id, session_id AS sessionId, name, title, storyboard_json AS storyboardJson, experiment_parent_id AS experimentParentId, thumbnail_key AS thumbnailKey, instagram_url AS instagramUrl, reported_views AS reportedViews, reported_shares AS reportedShares, verified_views AS verifiedViews, COALESCE(verified_views, reported_views) AS viewCount, metric_source AS metricSource, metric_updated_at AS metricUpdatedAt, meta_insights_json AS metaInsightsJson, meta_synced_at AS metaSyncedAt, analysis_json AS analysisJson, created_at AS createdAt FROM projects WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!row) return apiJson({ error: "Reel not found." }, 404);
  const history = await db.prepare("SELECT source, views, shares, observed_at AS observedAt FROM project_metrics WHERE project_id = ? ORDER BY observed_at DESC LIMIT 20").bind(id).all();
  const referrals = await db.prepare("SELECT COUNT(DISTINCT session_id) AS count FROM projects WHERE referred_by_project_id = ?").bind(id).first<{ count: number }>();
  const parent = row.experimentParentId ? await db.prepare("SELECT id, title, COALESCE(verified_views, reported_views) AS viewCount, metric_source AS metricSource, metric_updated_at AS metricUpdatedAt FROM projects WHERE id = ? AND session_id = ?")
    .bind(row.experimentParentId, row.sessionId).first<{ id: string; title: string; viewCount: number | null; metricSource: string; metricUpdatedAt: number | null }>() : null;
  const owner = Boolean(request.headers.get("cookie")?.match(/(?:^|;\s*)sw_(?:session|auth)=/)) && (await projectOwner(request)).id === row.sessionId;
  const storyboard = JSON.parse(String(row.storyboardJson)) as { hook: string; shots: unknown[] };
  return apiJson({ reel: {
    id: row.id, name: row.name, title: row.title,
    storyboard: { hook: storyboard.hook, shots: storyboard.shots },
    instagramUrl: row.instagramUrl, reportedViews: row.reportedViews, reportedShares: row.reportedShares, verifiedViews: row.verifiedViews, viewCount: row.viewCount, metricSource: row.metricSource,
    metricUpdatedAt: row.metricUpdatedAt, metaSyncedAt: row.metaSyncedAt, metaInsights: row.metaInsightsJson ? JSON.parse(String(row.metaInsightsJson)) : null, analysis: row.analysisJson ? JSON.parse(String(row.analysisJson)) : null,
    createdAt: row.createdAt, owner, history: history.results, referralSaves: referrals?.count || 0, parent, hasThumbnail: Boolean(row.thumbnailKey),
  } });
}
