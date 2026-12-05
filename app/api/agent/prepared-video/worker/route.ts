import { z } from "zod";
import { authorizedMonitorRun } from "@/lib/github-monitor-identity";
import { parseVideoProvenance } from "@/lib/prepared-video";
import { apiJson, bucket, database, safeId } from "@/lib/server";

type QueueRow = { id: string; handle: string; scanRequestedAt: number; scriptJson: string; analysisJson: string; attempts: number };
const MAX_MP4_BYTES = 10 * 1024 * 1024;
// The scanner can render immediately after a scan; the dedicated video
// workflow also drains jobs created after the scanner has finished.
const renderWorkflows = ["tiktok-monitor.yml", "prepared-video.yml"] as const;

export async function GET(request: Request) {
  if (!await authorizedMonitorRun(request, renderWorkflows)) return apiJson({ error: "Unauthorized." }, 401);
  try {
    const db = database(), now = Date.now();
    await db.prepare("UPDATE prepared_videos SET status = 'failed', error = 'Video rendering was interrupted twice.', updated_at = ? WHERE status = 'rendering' AND attempts >= 2 AND updated_at < ?")
      .bind(now, now - 10 * 60_000).run();
    const rows = await db.prepare("SELECT id, handle, scan_requested_at AS scanRequestedAt, script_json AS scriptJson, analysis_json AS analysisJson, attempts FROM prepared_videos WHERE script_json IS NOT NULL AND analysis_json IS NOT NULL AND (status = 'queued' OR (status = 'rendering' AND attempts < 2 AND updated_at < ?)) ORDER BY created_at ASC LIMIT 2")
      .bind(now - 10 * 60_000).all<QueueRow>();
    const jobs = [];
    for (const row of rows.results || []) {
      const claimed = await db.prepare("UPDATE prepared_videos SET status = 'rendering', attempts = attempts + 1, updated_at = ? WHERE id = ? AND (status = 'queued' OR (status = 'rendering' AND attempts < 2 AND updated_at < ?))")
        .bind(now, row.id, now - 10 * 60_000).run();
      if (claimed.meta.changes) jobs.push({ id: row.id, handle: row.handle, scanRequestedAt: row.scanRequestedAt, script: JSON.parse(row.scriptJson),
        sourceVideoIds: (JSON.parse(row.analysisJson) as { sourceVideos?: { videoId: string }[] }).sourceVideos?.map((source) => source.videoId).filter((id) => /^\d{10,24}$/.test(id)).slice(0, 2) || [] });
    }
    return apiJson({ jobs });
  } catch { return apiJson({ error: "Video queue unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!await authorizedMonitorRun(request, renderWorkflows)) return apiJson({ error: "Unauthorized." }, 401);
  const db = database();
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    if (Number(request.headers.get("content-length")) > 500) return apiJson({ error: "Request too large." }, 413);
    const raw = await request.text();
    if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid result." }, 400); }
    const parsed = z.object({ id: z.string().uuid(), scanRequestedAt: z.number().int(), error: z.string().max(200) }).strict().safeParse(body);
    if (!parsed.success) return apiJson({ error: "Invalid result." }, 400);
    const changed = await db.prepare("UPDATE prepared_videos SET status = 'failed', error = 'Video render unavailable. Please try again later.', updated_at = ? WHERE id = ? AND scan_requested_at = ? AND status = 'rendering'")
      .bind(Date.now(), parsed.data.id, parsed.data.scanRequestedAt).run();
    return changed.meta.changes ? apiJson({ saved: true }) : apiJson({ error: "Job is no longer active." }, 409);
  }
  if (request.headers.get("content-type") !== "video/mp4") return apiJson({ error: "Expected an MP4 video." }, 415);
  const id = request.headers.get("x-job-id") || "", generation = Number(request.headers.get("x-scan-requested-at"));
  if (!safeId(id) || !Number.isSafeInteger(generation) || generation < 1_500_000_000_000) return apiJson({ error: "Invalid job." }, 400);
  if (Number(request.headers.get("content-length")) > MAX_MP4_BYTES) return apiJson({ error: "Video too large." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length < 64 || bytes.length > MAX_MP4_BYTES || String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") return apiJson({ error: "Invalid MP4 video." }, 400);
  const job = await db.prepare("SELECT status, analysis_json AS analysisJson FROM prepared_videos WHERE id = ? AND scan_requested_at = ?")
    .bind(id, generation).first<{ status: string; analysisJson: string }>();
  if (!job || job.status !== "rendering") return apiJson({ error: "Job is no longer active." }, 409);
  const eligible = (JSON.parse(job.analysisJson) as { sourceVideos?: { videoId: string }[] }).sourceVideos?.map((source) => source.videoId) || [];
  const provenance = parseVideoProvenance(request.headers.get("x-media-source"), request.headers.get("x-source-video-ids"), eligible);
  if (!provenance) return apiJson({ error: "Invalid video provenance." }, 400);
  // A unique object key prevents a late retry from overwriting the winning upload.
  const key = `prepared/${id}/${crypto.randomUUID()}.mp4`;
  try {
    await bucket().put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
    const changed = await db.prepare("UPDATE prepared_videos SET status = 'ready', video_key = ?, media_source = ?, source_video_ids_json = ?, updated_at = ? WHERE id = ? AND scan_requested_at = ? AND status = 'rendering'")
      .bind(key, provenance.mediaSource, JSON.stringify(provenance.sourceVideoIds), Date.now(), id, generation).run();
    if (!changed.meta.changes) {
      await bucket().delete(key).catch(() => {});
      return apiJson({ error: "Job is no longer active." }, 409);
    }
    return apiJson({ saved: true });
  } catch (cause) {
    console.warn("Prepared video storage failed:", cause instanceof Error ? cause.message : "unknown error");
    await bucket().delete(key).catch(() => {});
    return apiJson({ error: "Could not store the video." }, 503);
  }
}
