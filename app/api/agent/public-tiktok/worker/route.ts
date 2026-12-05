import { z } from "zod";
import { authorizedMonitorRun } from "@/lib/github-monitor-identity";
import { tiktokAccount } from "@/lib/monitor";
import { HISTORY_ATTEMPT_FINISHED, publicHistoryQueueSql } from "@/lib/public-tiktok-history";
import { apiJson, database } from "@/lib/server";

const resultSchema = z.object({
  handle: z.string().max(100),
  requestedAt: z.number().int().min(1_500_000_000_000).max(4_102_444_800_000),
  videos: z.array(z.object({ videoId: z.string().regex(/^\d{10,24}$/), caption: z.string().max(300), views: z.number().int().min(0).max(100_000_000_000).nullable(), postedAt: z.number().int().min(1_500_000_000_000).max(4_102_444_800_000).nullable() }).strict()).max(40),
  batchIndex: z.number().int().min(0).max(13),
  isFinal: z.boolean(),
  listingFinished: z.boolean(),
  unavailable: z.boolean().optional(),
}).strict();

export async function GET(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  try {
    const rows = await database().prepare(publicHistoryQueueSql).all<{ handle: string; requestedAt: number; nextBatchIndex: number }>();
    return apiJson({ jobs: rows.results || [] });
  } catch { return apiJson({ error: "Scan queue unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  const raw = await request.text();
  if (raw.length > 24_000) return apiJson({ error: "Batch too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid batch." }, 400); }
  const parsed = resultSchema.safeParse(body);
  if (!parsed.success) {
    console.warn("Public TikTok scan batch rejected:", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.code}`).join(", "));
    return apiJson({ error: "Invalid batch." }, 400);
  }
  const handle = tiktokAccount(parsed.data.handle);
  if (!handle || (parsed.data.unavailable && (parsed.data.videos.length || parsed.data.batchIndex !== 0))) return apiJson({ error: "Invalid batch." }, 400);
  try {
    const db = database(), now = Date.now();
    const queued = await db.prepare("SELECT next_batch_index AS nextBatchIndex, requested_at AS requestedAt, status, scanned_at AS scannedAt, post_count AS postCount FROM public_tiktok_scans WHERE handle = ? AND (status = 'queued' OR (status = 'ready' AND listing_finished = 0 AND next_batch_index < 14))")
      .bind(handle).first<{ nextBatchIndex: number; requestedAt: number; status: string; scannedAt: number | null; postCount: number }>();
    if (!queued || queued.requestedAt !== parsed.data.requestedAt || (queued.nextBatchIndex !== parsed.data.batchIndex && parsed.data.batchIndex !== 0)) return apiJson({ error: "Scan batch out of order." }, 409);
    const videos = [...new Map(parsed.data.videos.map((video) => [video.videoId, video])).values()];
    if (!videos.length && !parsed.data.unavailable) return apiJson({ error: "Empty batch." }, 400);
    const statements = [];
    statements.push(...videos.map((video) => db.prepare(`INSERT INTO public_tiktok_posts (handle, video_id, caption, views, posted_at, observed_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM public_tiktok_scans WHERE handle = ? AND requested_at = ? AND next_batch_index = ? AND status = ?)
      ON CONFLICT(handle, video_id) DO UPDATE SET caption = excluded.caption,
      views = excluded.views, posted_at = COALESCE(excluded.posted_at, posted_at), observed_at = excluded.observed_at`)
      .bind(handle, video.videoId, video.caption, video.views, video.postedAt, queued.requestedAt, handle, queued.requestedAt, queued.nextBatchIndex, queued.status)));
    // A failed deeper listing must never discard the useful edge snapshot.
    const preserveSnapshot = queued.status === "ready" && queued.postCount > 0;
    const status = parsed.data.unavailable ? (preserveSnapshot ? "ready" : "unavailable") : (parsed.data.isFinal || preserveSnapshot ? "ready" : "queued");
    statements.push(db.prepare("UPDATE public_tiktok_scans SET status = ?, scanned_at = ?, post_count = (SELECT MIN(500, COUNT(*)) FROM public_tiktok_posts WHERE handle = ? AND observed_at = ?), listing_finished = ?, next_batch_index = ? WHERE handle = ? AND status = ? AND next_batch_index = ? AND requested_at = ?")
      .bind(status, parsed.data.unavailable && preserveSnapshot ? queued.scannedAt : status === "ready" || status === "unavailable" ? now : null,
        handle, queued.requestedAt, parsed.data.isFinal && parsed.data.listingFinished ? 1 : 0,
        parsed.data.isFinal || parsed.data.unavailable ? HISTORY_ATTEMPT_FINISHED : parsed.data.batchIndex + 1, handle, queued.status, queued.nextBatchIndex, queued.requestedAt));
    const saved = await db.batch(statements);
    if (saved.at(-1)?.meta.changes !== 1) return apiJson({ error: "Scan batch could not be committed." }, 409);
    return apiJson({ saved: videos.length });
  } catch { return apiJson({ error: "Could not save public scan." }, 503); }
}
