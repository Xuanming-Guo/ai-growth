import { statsFor, type Post } from "@/lib/agent";
import { tiktokAccount } from "@/lib/monitor";
import { apiJson, database, sameOrigin } from "@/lib/server";

type ScanRow = { handle: string; status: string; requestedAt: number; scannedAt: number | null; postCount: number };
type PostRow = { videoId: string; caption: string; views: number | null; postedAt: number | null; observedAt: number };

export async function GET(request: Request) {
  const handle = tiktokAccount(new URL(request.url).searchParams.get("handle") || "");
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  try {
    const db = database();
    const scan = await db.prepare("SELECT handle, status, requested_at AS requestedAt, scanned_at AS scannedAt, post_count AS postCount FROM public_tiktok_scans WHERE handle = ?")
      .bind(handle).first<ScanRow>();
    if (!scan) return apiJson({ status: "not_requested", handle });
    const rows = await db.prepare("SELECT video_id AS videoId, caption, views, posted_at AS postedAt, observed_at AS observedAt FROM public_tiktok_posts WHERE handle = ? ORDER BY posted_at DESC LIMIT 20")
      .bind(handle).all<PostRow>();
    const posts = (rows.results || []).map((row) => ({ ...row, url: `https://www.tiktok.com/@${handle}/video/${row.videoId}` }));
    const counted: Post[] = posts.filter((post) => post.views !== null).map((post) => ({ platform: "tiktok", url: post.url, caption: post.caption, views: post.views!, likes: null, comments: null, postedAt: post.postedAt }));
    const stats = statsFor("tiktok", handle, counted);
    return apiJson({ ...scan, posts, usualViews: stats?.usualViews ?? null, best: stats?.best ?? null, breakouts: stats?.breakouts ?? [], source: "public TikTok page via scheduled scan; counts can change" });
  } catch { return apiJson({ error: "Public scan unavailable." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const raw = await request.text();
  if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = tiktokAccount(typeof body === "object" && body && "handle" in body ? String(body.handle) : "");
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  try {
    const db = database(), now = Date.now();
    const previous = await db.prepare("SELECT status, requested_at AS requestedAt, scanned_at AS scannedAt FROM public_tiktok_scans WHERE handle = ?")
      .bind(handle).first<{ status: string; requestedAt: number; scannedAt: number | null }>();
    if (previous && ((previous.status === "ready" && previous.scannedAt && now - previous.scannedAt < 6 * 60 * 60_000) ||
      (previous.status === "queued" && now - previous.requestedAt < 20 * 60_000))) return apiJson({ status: previous.status, handle, scannedAt: previous.scannedAt });
    const key = `public_tiktok_scan:${new Date(now).toISOString().slice(0, 10)}`;
    const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(key, now).first<{ attempts: number }>();
    if ((usage?.attempts || 0) > 40) return apiJson({ error: "Today's public scan slots are full. Try again tomorrow." }, 429);
    await db.prepare("INSERT INTO public_tiktok_scans (handle, requested_at, status) VALUES (?, ?, 'queued') ON CONFLICT(handle) DO UPDATE SET requested_at = excluded.requested_at, status = 'queued'")
      .bind(handle, now).run();
    return apiJson({ status: "queued", handle }, 202);
  } catch { return apiJson({ error: "Could not queue the public scan." }, 503); }
}
