import { z } from "zod";
import { authorizedMonitorRun } from "@/lib/github-monitor-identity";
import { tiktokAccount } from "@/lib/monitor";
import { apiJson, database } from "@/lib/server";

const resultSchema = z.object({
  handle: z.string().max(100),
  videos: z.array(z.object({
    videoId: z.string().regex(/^\d{10,24}$/),
    caption: z.string().max(300),
    views: z.number().int().min(0).max(100_000_000_000).nullable(),
    postedAt: z.number().int().min(1_500_000_000_000).max(4_102_444_800_000).nullable(),
  }).strict()).max(20),
}).strict();

type WatchRow = { accountId: string; handlesJson: string };
async function watchers(dueOnly = false): Promise<WatchRow[]> {
  const query = `SELECT account_id AS accountId, tiktok_handles_json AS handlesJson FROM monitor_settings
    WHERE enabled = 1 AND tiktok_handles_json != '[]'${dueOnly ? " AND (tiktok_last_checked_at IS NULL OR tiktok_last_checked_at < ?)" : ""}
    ORDER BY COALESCE(tiktok_last_checked_at, 0) ASC LIMIT 200`;
  const statement = database().prepare(query);
  const rows = await (dueOnly ? statement.bind(Date.now() - 60 * 60_000) : statement).all<WatchRow>();
  return rows.results || [];
}
function handles(row: WatchRow): string[] {
  try {
    const parsed: unknown = JSON.parse(row.handlesJson);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").map(tiktokAccount).filter((item): item is string => item !== null) : [];
  } catch { return []; }
}
function median(values: number[]): number | null {
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (sorted.length < 3) return null;
  const middle = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

export async function GET(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  try {
    const rows = await watchers(true);
    const uniqueHandles = [...new Set(rows.flatMap(handles))];
    return apiJson({ handles: uniqueHandles.slice(0, 5), truncated: rows.length === 200 || uniqueHandles.length > 5 });
  } catch { return apiJson({ error: "Watchlist unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  const raw = await request.text();
  if (raw.length > 20_000) return apiJson({ error: "Batch too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid batch." }, 400); }
  const parsed = resultSchema.safeParse(body);
  if (!parsed.success) return apiJson({ error: "Invalid batch." }, 400);
  const handle = tiktokAccount(parsed.data.handle);
  if (!handle) return apiJson({ error: "Invalid account." }, 400);
  const videos = [...new Map(parsed.data.videos.map((video) => [video.videoId, video])).values()];
  try {
    const rows = (await watchers()).filter((row) => handles(row).includes(handle));
    if (!rows.length) return apiJson({ error: "Account is not opted in." }, 409);
    const now = Date.now(), db = database();
    const sampleMedianViews = median(videos.map((video) => video.views || 0));
    for (const row of rows) {
      const statements = videos.map((video) => db.prepare(`INSERT INTO monitor_tiktok_discoveries
        (id, account_id, handle, video_id, url, caption, views, posted_at, first_seen_at, last_seen_at, sample_median_views)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id, video_id) DO UPDATE SET
          caption = CASE WHEN excluded.caption != '' THEN excluded.caption ELSE caption END,
          views = COALESCE(excluded.views, views), posted_at = COALESCE(excluded.posted_at, posted_at),
          last_seen_at = excluded.last_seen_at, sample_median_views = excluded.sample_median_views`)
        .bind(crypto.randomUUID(), row.accountId, handle, video.videoId, `https://www.tiktok.com/@${handle}/video/${video.videoId}`,
          video.caption, video.views, video.postedAt, now, now, sampleMedianViews));
      statements.push(db.prepare("UPDATE monitor_settings SET tiktok_last_checked_at = ? WHERE account_id = ? AND enabled = 1").bind(now, row.accountId));
      await db.batch(statements);
    }
    return apiJson({ saved: videos.length, watchers: rows.length, checkedAt: now });
  } catch (cause) {
    console.warn("TikTok discovery save failed:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ error: "Could not save discovered videos." }, 503);
  }
}
