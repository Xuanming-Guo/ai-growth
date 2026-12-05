import { apiJson, database } from "@/lib/server";

type Row = { handle: string; videoId: string; caption: string; views: number; postedAt: number; analysisJson: string; usualViews: number };
type Read = { hookLine?: string; whyItHooks?: string; humour?: string; culture?: string; audienceSignal?: string; whatPeopleSay?: string; recipe?: string[]; format?: string; opening?: string; evidence?: { transcript?: boolean; counts?: Record<string, unknown> | null; topComment?: { text: string; likes: number } | null } };

const recentDays = 30;
// Calculate each creator's median from their complete current scan, then rank
// recent, analysed posts by views relative to that median. Limiting by raw
// views first would hide a small creator's strongest breakout.
const viralWallQuery = `WITH current_posts AS (
  SELECT p.handle, p.video_id AS videoId, p.caption, p.views, p.posted_at AS postedAt,
    p.analysis_json AS analysisJson, p.analysis_status AS analysisStatus,
    ROW_NUMBER() OVER (PARTITION BY p.handle ORDER BY p.views) AS viewRank,
    COUNT(*) OVER (PARTITION BY p.handle) AS viewCount
  FROM public_tiktok_posts p JOIN public_tiktok_scans s ON s.handle = p.handle
  WHERE s.status = 'ready' AND p.observed_at = s.requested_at AND p.views IS NOT NULL
), baselines AS (
  SELECT handle, ROUND(AVG(views)) AS usualViews
  FROM current_posts
  WHERE viewRank IN (CAST((viewCount + 1) / 2 AS INTEGER), CAST((viewCount + 2) / 2 AS INTEGER))
  GROUP BY handle
  HAVING MAX(viewCount) >= 3 AND ROUND(AVG(views)) > 0
)
SELECT p.handle, p.videoId, p.caption, p.views, p.postedAt, p.analysisJson, b.usualViews
FROM current_posts p JOIN baselines b ON b.handle = p.handle
WHERE p.analysisStatus = 'done' AND p.analysisJson LIKE '%"whyItHooks"%'
  AND p.postedAt >= ? AND p.postedAt <= ?
  AND ROUND(CAST(p.views AS REAL) / b.usualViews, 1) >= 1.5
ORDER BY CAST(p.views AS REAL) / b.usualViews DESC, p.views DESC
LIMIT 24`;

/** Recent public TikTok posts that beat their creator's usual views, each with its deep read. */
export async function GET() {
  try {
    const now = Date.now();
    const rows = await database().prepare(viralWallQuery).bind(now - recentDays * 86_400_000, now).all<Row>();
    const posts = (rows.results || []).flatMap((row) => {
      let read: Read;
      try { read = JSON.parse(row.analysisJson) as Read; } catch { return []; }
      return [{ handle: row.handle, videoId: row.videoId, url: `https://www.tiktok.com/@${row.handle}/video/${row.videoId}`, caption: row.caption.slice(0, 200),
        views: row.views, postedAt: row.postedAt, usualViews: row.usualViews, score: Math.round(row.views / row.usualViews * 10) / 10, read }];
    });
    return apiJson({ posts, recentDays, source: "Public TikTok posts published in the past 30 days and read by ABG. Views are as of the last scan and can change." });
  } catch { return apiJson({ error: "The viral wall is unavailable right now." }, 503); }
}
