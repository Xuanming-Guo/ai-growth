import { database, safeId } from "@/lib/server";
import type { StrategyInput, StrategyOutput } from "@/lib/strategy";

export type PlanRow = { id: string; accountId: string; mode: "launch" | "grow"; platform: "instagram" | "youtube"; inputJson: string; outputJson: string; source: string; revision: number; createdAt: number; updatedAt: number };

export async function ownedPlan(id: string, accountId: string): Promise<PlanRow | null> {
  if (!safeId(id)) return null;
  return database().prepare("SELECT id, account_id AS accountId, mode, platform, input_json AS inputJson, output_json AS outputJson, source, revision, created_at AS createdAt, updated_at AS updatedAt FROM strategy_plans WHERE id = ? AND account_id = ?")
    .bind(id, accountId).first<PlanRow>();
}

export async function planDetail(row: PlanRow) {
  const db = database();
  const posts = await db.prepare("SELECT id, kind, url, platform, brief_index AS briefIndex, published_at AS publishedAt, created_at AS createdAt FROM strategy_posts WHERE plan_id = ? AND account_id = ? ORDER BY created_at DESC LIMIT 30").bind(row.id, row.accountId).all<{ id: string; kind: string; url: string; platform: string; briefIndex: number | null; publishedAt: number | null; createdAt: number }>();
  const actions = await db.prepare("SELECT action_key AS actionKey, completed_at AS completedAt FROM strategy_actions WHERE plan_id = ? ORDER BY completed_at").bind(row.id).all<{ actionKey: string; completedAt: number }>();
  const videos = await db.prepare("SELECT id, kind, duration_seconds AS durationSeconds, analysis_json AS analysisJson, created_at AS createdAt FROM strategy_videos WHERE plan_id = ? AND account_id = ? ORDER BY created_at DESC LIMIT 10").bind(row.id, row.accountId).all<{ id: string; kind: string; durationSeconds: number; analysisJson: string; createdAt: number }>();
  const postRows = posts.results || [];
  const metrics = postRows.length ? await db.prepare(`SELECT post_id AS postId, source, views, likes, comments, shares, observed_at AS observedAt FROM strategy_metrics WHERE post_id IN (${postRows.map(() => "?").join(",")}) AND account_id = ? ORDER BY observed_at DESC LIMIT 120`)
    .bind(...postRows.map((post) => post.id), row.accountId).all<{ postId: string; source: string; views: number | null; likes: number | null; comments: number | null; shares: number | null; observedAt: number }>() : { results: [] };
  return {
    id: row.id, mode: row.mode, platform: row.platform, input: JSON.parse(row.inputJson) as StrategyInput,
    output: JSON.parse(row.outputJson) as StrategyOutput, source: row.source, revision: row.revision,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
    posts: postRows.map((post) => ({ ...post, readings: (metrics.results || []).filter((reading) => reading.postId === post.id) })),
    actions: actions.results || [],
    videos: (videos.results || []).map(({ analysisJson, ...video }) => ({ ...video, analysis: JSON.parse(analysisJson) })),
  };
}
