import { statsFor, type Post } from "@/lib/agent";
import { tiktokAccount } from "@/lib/monitor";
import { scanTikTokAtEdge } from "@/lib/public-tiktok-edge";
import { HISTORY_ATTEMPT_FINISHED, publicHistoryStatus } from "@/lib/public-tiktok-history";
import { apiJson, database, sameOrigin, session } from "@/lib/server";

type ScanRow = { handle: string; status: string; requestedAt: number; scannedAt: number | null; postCount: number; listingFinished: number; nextBatchIndex: number };
type PostRow = { videoId: string; caption: string; views: number | null; postedAt: number | null; observedAt: number; mediaKind: string | null; analysisStatus: string; analysisAttempts: number; analysisJson: string | null };

export async function GET(request: Request) {
  const handle = tiktokAccount(new URL(request.url).searchParams.get("handle") || "");
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  try {
    const db = database();
    const scan = await db.prepare("SELECT handle, status, requested_at AS requestedAt, scanned_at AS scannedAt, post_count AS postCount, listing_finished AS listingFinished, next_batch_index AS nextBatchIndex FROM public_tiktok_scans WHERE handle = ?")
      .bind(handle).first<ScanRow>();
    if (!scan) return apiJson({ status: "not_requested", handle });
    const rows = await db.prepare("SELECT video_id AS videoId, caption, views, posted_at AS postedAt, observed_at AS observedAt, media_kind AS mediaKind, analysis_status AS analysisStatus, analysis_attempts AS analysisAttempts, analysis_json AS analysisJson FROM public_tiktok_posts WHERE handle = ? AND observed_at = ? ORDER BY posted_at DESC LIMIT 500")
      .bind(handle, scan.requestedAt).all<PostRow>();
    const posts = (rows.results || []).map((row) => ({ videoId: row.videoId, caption: row.caption, views: row.views, postedAt: row.postedAt, mediaKind: row.mediaKind, analysisStatus: row.analysisStatus, analysisAttempts: row.analysisAttempts,
      analysis: row.analysisJson ? JSON.parse(row.analysisJson) as unknown : null, url: `https://www.tiktok.com/@${handle}/video/${row.videoId}` }));
    const counted: Post[] = posts.filter((post) => post.views !== null).map((post) => ({ platform: "tiktok", url: post.url, caption: post.caption, views: post.views!, likes: null, comments: null, postedAt: post.postedAt }));
    const stats = statsFor("tiktok", handle, counted);
    const best = stats?.best ? posts.find((post) => post.url === stats.best!.url) : null;
    // A usable bounded snapshot is final for this request. There is no unattended
    // continuation runner, so never promise that more history is still loading.
    const status = scan.status === "queued" && Date.now() - scan.requestedAt > 60_000 ? "unavailable" : scan.status;
    return apiJson({ ...scan, status, historyStatus: publicHistoryStatus({ ...scan, status, nextBatchIndex: status === "ready" ? HISTORY_ATTEMPT_FINISHED : scan.nextBatchIndex }), listingFinished: Boolean(scan.listingFinished), posts: posts.slice(0, 20), analyzedCount: posts.filter((post) => post.analysisStatus === "done").length,
      inspectionUnavailable: posts.filter((post) => post.analysisStatus === "unavailable" || (post.analysisStatus !== "done" && post.analysisAttempts >= 2)).length,
      usualViews: stats?.usualViews ?? null, best: best ? { ...best, score: stats!.best!.score } : null,
      visualExamples: posts.filter((post) => post.analysisStatus === "done").sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 4),
      source: "accessible public TikTok listing snapshot; counts can change",
      ...(status === "unavailable" ? { error: "TikTok did not return enough public posts. Try again later or use your own footage." } : {}) });
  } catch { return apiJson({ error: "Public scan unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 500) return apiJson({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = tiktokAccount(typeof body === "object" && body && "handle" in body ? String(body.handle) : "");
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  try {
    const db = database(), now = Date.now();
    const visitor = session(request);
    const previous = await db.prepare("SELECT status, requested_at AS requestedAt, scanned_at AS scannedAt, listing_finished AS listingFinished, post_count AS postCount FROM public_tiktok_scans WHERE handle = ?")
      .bind(handle).first<{ status: string; requestedAt: number; scannedAt: number | null; listingFinished: number; postCount: number }>();
    if (previous && ((previous.status === "ready" && previous.scannedAt && now - previous.scannedAt < 6 * 60 * 60_000) ||
      (previous.status === "queued" && now - previous.requestedAt < 60_000))) return apiJson({ status: previous.status, handle, scannedAt: previous.scannedAt }, 200, visitor.cookie);
    const visitorKey = `public_tiktok_visitor:${visitor.id}:${new Date(now).toISOString().slice(0, 10)}`;
    const visitorUsage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(visitorKey, now).first<{ attempts: number }>();
    if ((visitorUsage?.attempts || 0) > 3) return apiJson({ error: "You've used today's three new profile scans. Previously scanned accounts still open; new scans reset at midnight UTC." }, 429, visitor.cookie);
    const key = `public_tiktok_scan:${new Date(now).toISOString().slice(0, 10)}`;
    const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(key, now).first<{ attempts: number }>();
    if ((usage?.attempts || 0) > 40) return apiJson({ error: "Today's new profile scan capacity is full. Previously scanned accounts still open; new scans reset at midnight UTC." }, 429, visitor.cookie);
    await db.prepare("INSERT INTO public_tiktok_scans (handle, requested_at, status) VALUES (?, ?, 'queued') ON CONFLICT(handle) DO UPDATE SET requested_at = excluded.requested_at, status = 'queued', scanned_at = NULL, post_count = 0, next_batch_index = 0, listing_finished = 0")
      .bind(handle, now).run();
    try {
      const edge = await scanTikTokAtEdge(handle);
      const scannedAt = Date.now();
      const saved = await db.batch([
        ...edge.posts.map((post) => db.prepare(`INSERT INTO public_tiktok_posts (handle, video_id, caption, views, posted_at, observed_at, media_kind)
          SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM public_tiktok_scans WHERE handle = ? AND status = 'queued' AND requested_at = ?)
          ON CONFLICT(handle, video_id) DO UPDATE SET caption = excluded.caption,
          views = excluded.views, posted_at = COALESCE(excluded.posted_at, posted_at),
          observed_at = excluded.observed_at, media_kind = excluded.media_kind`)
          .bind(handle, post.videoId, post.caption, post.views, post.postedAt, now, post.mediaKind, handle, now)),
        db.prepare("UPDATE public_tiktok_scans SET status = 'ready', scanned_at = ?, post_count = ?, listing_finished = ?, next_batch_index = ? WHERE handle = ? AND status = 'queued' AND requested_at = ?")
          .bind(scannedAt, edge.posts.length, edge.listingFinished ? 1 : 0, HISTORY_ATTEMPT_FINISHED, handle, now),
      ]);
      if (saved.at(-1)?.meta.changes === 1) {
        return apiJson({ status: "ready", handle, scannedAt, postCount: edge.posts.length, listingFinished: edge.listingFinished, historyStatus: edge.listingFinished ? "complete" : "partial" }, 200, visitor.cookie);
      }
    } catch (cause) {
      console.warn("Public TikTok listing unavailable:", cause instanceof Error ? cause.message : "unknown");
    }
    await db.prepare("UPDATE public_tiktok_scans SET status = 'unavailable', next_batch_index = ? WHERE handle = ? AND status = 'queued' AND requested_at = ?")
      .bind(HISTORY_ATTEMPT_FINISHED, handle, now).run();
    return apiJson({ status: "unavailable", handle, error: "TikTok did not return enough public posts. Try again later or use your own footage." }, 422, visitor.cookie);
  } catch { return apiJson({ error: "Could not queue the public scan." }, 503); }
}
