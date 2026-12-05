import { median, trendScore } from "@/lib/trend-score";
import { apiJson, database } from "@/lib/server";

type Row = { handle: string; videoId: string; caption: string; views: number; postedAt: number | null; analysisJson: string };
type Read = { hookLine?: string; whyItHooks?: string; humour?: string; culture?: string; audienceSignal?: string; recipe?: string[]; format?: string; opening?: string; evidence?: { transcript?: boolean; counts?: Record<string, unknown> | null } };

/** The viral wall: public posts that beat their own creator's usual views, each with its deep read. */
export async function GET() {
  try {
    const db = database();
    const rows = await db.prepare(`SELECT p.handle, p.video_id AS videoId, p.caption, p.views, p.posted_at AS postedAt, p.analysis_json AS analysisJson
      FROM public_tiktok_posts p JOIN public_tiktok_scans s ON s.handle = p.handle
      WHERE s.status = 'ready' AND p.observed_at = s.requested_at AND p.analysis_status = 'done' AND p.views IS NOT NULL
        AND p.analysis_json LIKE '%"whyItHooks"%' ORDER BY p.views DESC LIMIT 200`).all<Row>();
    const handles = [...new Set((rows.results || []).map((row) => row.handle))].slice(0, 40);
    // Each creator's usual = median views of their scanned posts, so a small account's hit counts too.
    const usual = new Map<string, number>();
    for (const handle of handles) {
      const views = await db.prepare("SELECT p.views FROM public_tiktok_posts p JOIN public_tiktok_scans s ON s.handle = p.handle WHERE p.handle = ? AND p.observed_at = s.requested_at AND p.views IS NOT NULL")
        .bind(handle).all<{ views: number }>();
      const counted = (views.results || []).map((row) => row.views);
      if (counted.length >= 3) usual.set(handle, median(counted));
    }
    const posts = (rows.results || []).flatMap((row) => {
      const base = usual.get(row.handle);
      if (!base) return [];
      let read: Read;
      try { read = JSON.parse(row.analysisJson) as Read; } catch { return []; }
      return [{ handle: row.handle, videoId: row.videoId, url: `https://www.tiktok.com/@${row.handle}/video/${row.videoId}`, caption: row.caption.slice(0, 200),
        views: row.views, postedAt: row.postedAt, usualViews: base, score: trendScore(row.views, base), read }];
    }).filter((post) => post.score >= 1.5).sort((a, b) => b.score - a.score).slice(0, 24);
    return apiJson({ posts, source: "Public TikTok posts read by ABG. Views are as of the last scan and can change." });
  } catch { return apiJson({ error: "The viral wall is unavailable right now." }, 503); }
}
