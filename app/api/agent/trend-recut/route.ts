import { z } from "zod";
import { finishAi, reserveAi, structuredAi } from "@/lib/ai";
import { tiktokAccount } from "@/lib/monitor";
import { nicheFromCaptions, recutInstructions, recutSchema, validRecut, type RecutPlan } from "@/lib/recut-plan";
import { apiJson, database, sameOrigin, session } from "@/lib/server";
import { nicheTrends } from "@/lib/trend-research";

// A trend recut is its own prepared video, one generation after the footage-upgrade slot (scan + 2),
// so it never replaces the creator's ordinary prepared video.
const RECUT_SLOT = 2;
type Row = { videoId: string; caption: string; views: number | null; postedAt: number | null; mediaKind: string | null; analysisJson: string };
type Job = { id: string; status: string; scriptJson: string | null; error: string | null };

function output(job: Job | null, handle: string) {
  if (!job) return { status: "not_requested", handle };
  const script = job.scriptJson ? JSON.parse(job.scriptJson) as { recut?: RecutPlan; caption?: string } : null;
  return { id: job.id, handle, status: job.status, plan: script?.recut || null, caption: script?.caption || null, error: job.status === "failed" ? job.error : null,
    previewUrl: job.status === "ready" ? `/api/agent/prepared-video/${job.id}/file` : null,
    downloadUrl: job.status === "ready" ? `/api/agent/prepared-video/${job.id}/file?download=1` : null };
}

async function scanOf(handle: string) {
  return database().prepare("SELECT requested_at AS requestedAt, status FROM public_tiktok_scans WHERE handle = ?").bind(handle).first<{ requestedAt: number; status: string }>();
}

export async function GET(request: Request) {
  const handle = tiktokAccount(new URL(request.url).searchParams.get("handle") || "");
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  const visitor = session(request), scan = await scanOf(handle);
  if (!scan) return apiJson({ status: "not_requested", handle }, 200, visitor.cookie);
  const job = await database().prepare("SELECT id, status, script_json AS scriptJson, error FROM prepared_videos WHERE session_id = ? AND handle = ? AND scan_requested_at = ?")
    .bind(visitor.id, handle, scan.requestedAt + RECUT_SLOT).first<Job>();
  return apiJson(output(job, handle), 200, visitor.cookie);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const raw = await request.text();
  if (raw.length > 300) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const parsed = z.object({ handle: z.string().max(100) }).strict().safeParse(body);
  const handle = parsed.success ? tiktokAccount(parsed.data.handle) : null;
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  const visitor = session(request), db = database(), now = Date.now();
  const scan = await scanOf(handle);
  if (!scan || scan.status !== "ready") return apiJson({ status: "scan_pending", error: "Scan this account first, then come back." }, 202, visitor.cookie);
  const slot = scan.requestedAt + RECUT_SLOT;
  const existing = await db.prepare("SELECT id, status, script_json AS scriptJson, error, updated_at AS updatedAt FROM prepared_videos WHERE session_id = ? AND handle = ? AND scan_requested_at = ?")
    .bind(visitor.id, handle, slot).first<Job & { updatedAt: number }>();
  if (existing && existing.status !== "failed") return apiJson(output(existing, handle), 200, visitor.cookie);
  if (existing) await db.prepare("DELETE FROM prepared_videos WHERE id = ? AND status = 'failed'").bind(existing.id).run();

  const rows = (await db.prepare(`SELECT video_id AS videoId, caption, views, posted_at AS postedAt, media_kind AS mediaKind, analysis_json AS analysisJson
    FROM public_tiktok_posts WHERE handle = ? AND observed_at = ? AND analysis_status = 'done' AND analysis_json IS NOT NULL ORDER BY views DESC LIMIT 40`)
    .bind(handle, scan.requestedAt).all<Row>()).results || [];
  if (rows.length < 2) return apiJson({ error: "Fewer than two of this account's posts have been watched yet. Try again in a few minutes." }, 422, visitor.cookie);
  const captions = (await db.prepare("SELECT caption FROM public_tiktok_posts WHERE handle = ? AND observed_at = ? LIMIT 200").bind(handle, scan.requestedAt).all<{ caption: string }>()).results || [];
  const niche = nicheFromCaptions(captions.map((row) => row.caption)) || "lifestyle";
  const research = await nicheTrends(niche);
  const trends = research.trends.filter((trend) => trend.brandSafe);
  if (!trends.length) return apiJson({ error: "Couldn't find current, brand-safe trends for this niche right now. Try again later.", niche, status: research.status }, 503, visitor.cookie);

  const reservation = await reserveAi(visitor.id, "trend_recut");
  if (!reservation) return apiJson({ error: "Recuts are at capacity today. Try again tomorrow." }, 429, visitor.cookie);
  try {
    const posts = rows.map((row) => ({ id: row.videoId, mediaKind: row.mediaKind, views: row.views,
      posted: row.postedAt ? new Date(row.postedAt).toISOString().slice(0, 10) : null, caption: row.caption.slice(0, 160), frames: JSON.parse(row.analysisJson) as unknown }));
    const draft = await structuredAi("creator_strategy_trend_recut", recutSchema, [{ type: "input_text", text: JSON.stringify({ handle, niche, trends, posts }) }], recutInstructions);
    const plan = validRecut(draft, new Set(rows.map((row) => row.videoId)), trends);
    if (!plan) throw new Error("The plan did not use this account's watched posts.");
    const sources = [...new Set(plan.shots.map((shot) => shot.videoId))];
    // The renderer's script slots are filled from the plan so older code paths stay valid.
    const script = { hook: plan.before || plan.after, lines: [plan.after, plan.trendName.slice(0, 110), (plan.sound || "Add a trending sound").slice(0, 110)],
      cta: (plan.sound ? `Add "${plan.sound}" in TikTok` : "Add a trending sound in TikTok").slice(0, 80), caption: plan.caption || plan.after,
      topic: plan.trendName.slice(0, 60), sourceSummary: `Trend recut of ${sources.length} posts from @${handle}: ${plan.trendName}.`, recut: plan };
    const analysis = { trend: plan.trendName, trendSourceUrl: plan.trendSourceUrl, why: plan.why, niche, sourceVideos: sources.map((videoId) => ({ videoId })) };
    await db.prepare(`INSERT INTO prepared_videos (id, session_id, handle, scan_requested_at, status, script_json, analysis_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?)`).bind(crypto.randomUUID(), visitor.id, handle, slot, JSON.stringify(script), JSON.stringify(analysis), now, now).run();
    await finishAi(reservation, true).catch(() => {});
    const job = await db.prepare("SELECT id, status, script_json AS scriptJson, error FROM prepared_videos WHERE session_id = ? AND handle = ? AND scan_requested_at = ?")
      .bind(visitor.id, handle, slot).first<Job>();
    return apiJson({ ...output(job, handle), niche, trends }, 202, visitor.cookie);
  } catch (cause) {
    console.warn("Trend recut planning failed:", cause instanceof Error ? cause.message : "unknown error");
    await finishAi(reservation, false).catch(() => {});
    return apiJson({ error: "Couldn't plan a recut right now. Try again in a minute." }, 503, visitor.cookie);
  }
}
