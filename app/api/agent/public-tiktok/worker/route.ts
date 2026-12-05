import { z } from "zod";
import { authorizedMonitorRun } from "@/lib/github-monitor-identity";
import { tiktokAccount } from "@/lib/monitor";
import { apiJson, database } from "@/lib/server";

const resultSchema = z.object({
  handle: z.string().max(100),
  videos: z.array(z.object({ videoId: z.string().regex(/^\d{10,24}$/), caption: z.string().max(300), views: z.number().int().min(0).max(100_000_000_000).nullable(), postedAt: z.number().int().min(1_500_000_000_000).max(4_102_444_800_000).nullable() }).strict()).max(20),
  unavailable: z.boolean().optional(),
}).strict();

export async function GET(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  try {
    const rows = await database().prepare("SELECT handle FROM public_tiktok_scans WHERE status = 'queued' ORDER BY requested_at ASC LIMIT 5").all<{ handle: string }>();
    return apiJson({ handles: (rows.results || []).map((row) => row.handle) });
  } catch { return apiJson({ error: "Scan queue unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  const raw = await request.text();
  if (raw.length > 20_000) return apiJson({ error: "Batch too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid batch." }, 400); }
  const parsed = resultSchema.safeParse(body);
  if (!parsed.success) {
    console.warn("Public TikTok scan batch rejected:", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.code}`).join(", "));
    return apiJson({ error: "Invalid batch." }, 400);
  }
  const handle = tiktokAccount(parsed.data.handle);
  if (!handle || (parsed.data.unavailable && parsed.data.videos.length)) return apiJson({ error: "Invalid batch." }, 400);
  try {
    const db = database(), now = Date.now();
    const queued = await db.prepare("SELECT handle FROM public_tiktok_scans WHERE handle = ? AND status = 'queued'").bind(handle).first();
    if (!queued) return apiJson({ error: "Scan not queued." }, 409);
    const videos = [...new Map(parsed.data.videos.map((video) => [video.videoId, video])).values()];
    const statements = videos.map((video) => db.prepare(`INSERT INTO public_tiktok_posts (handle, video_id, caption, views, posted_at, observed_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(handle, video_id) DO UPDATE SET caption = excluded.caption,
      views = COALESCE(excluded.views, views), posted_at = COALESCE(excluded.posted_at, posted_at), observed_at = excluded.observed_at`)
      .bind(handle, video.videoId, video.caption, video.views, video.postedAt, now));
    statements.push(db.prepare("UPDATE public_tiktok_scans SET status = ?, scanned_at = ?, post_count = ? WHERE handle = ? AND status = 'queued'")
      .bind(parsed.data.unavailable ? "unavailable" : "ready", now, videos.length, handle));
    await db.batch(statements);
    return apiJson({ saved: videos.length });
  } catch { return apiJson({ error: "Could not save public scan." }, 503); }
}
