import { getAccount } from "@/lib/auth";
import { readMonitorSettings } from "@/lib/monitor-data";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { canonicalTiktokVideo, lookupTikwm, viewReading } from "@/lib/tiktok-watch";

type VideoRow = { id: string; url: string; creator: string; note: string; createdAt: number };
type ReadingRow = { videoId: string; views: number; source: string; recordedAt: number };

export async function GET(request: Request) {
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to view your TikTok log." }, 401);
  try {
    const db = database();
    const [videos, readings] = await Promise.all([
      db.prepare("SELECT id, url, creator, note, created_at AS createdAt FROM monitor_tiktok_videos WHERE account_id = ? ORDER BY created_at DESC LIMIT 25")
        .bind(account.id).all<VideoRow>(),
      db.prepare("SELECT video_id AS videoId, views, source, recorded_at AS recordedAt FROM monitor_tiktok_readings WHERE account_id = ? ORDER BY recorded_at DESC LIMIT 2500")
        .bind(account.id).all<ReadingRow>(),
    ]);
    return apiJson({ videos: (videos.results || []).map((video) => ({ ...video, readings: (readings.results || []).filter((reading) => reading.videoId === video.id).reverse() })) });
  } catch { return apiJson({ error: "TikTok readings could not be loaded." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to record TikTok views." }, 401);
  const settings = await readMonitorSettings(account.id);
  if (!settings?.enabled) return apiJson({ error: "Turn on monitoring before logging views." }, 409);
  const raw = await request.text();
  if (raw.length > 1000) return apiJson({ error: "Keep this reading short." }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid reading." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return apiJson({ error: "Invalid reading." }, 400);
  const video = canonicalTiktokVideo(body.url);
  const lookup = body.lookup === true;
  const sourceHint = body.sourceHint === "browser-tikwm" ? "browser-tikwm" : "manual";
  let views = lookup ? null : viewReading(body.views);
  const note = typeof body.note === "string" ? body.note.trim().replace(/\s+/g, " ") : "";
  if (!video || (!lookup && views === null) || note.length > 120 || (body.sourceHint !== undefined && body.sourceHint !== "browser-tikwm")) return apiJson({ error: "Add a full public TikTok video link and a whole-number view count." }, 400);
  const db = database();
  const now = Date.now();
  let lookupFailure = "source-unavailable";
  try {
    const daily = await db.prepare("SELECT COUNT(*) AS count FROM monitor_tiktok_readings WHERE account_id = ? AND recorded_at > ?")
      .bind(account.id, now - 86_400_000).first<{ count: number }>();
    if ((daily?.count || 0) >= 50) return apiJson({ error: "You have recorded 50 readings today. Try again tomorrow." }, 429);
    if (lookup) {
      const [accountLookups, siteLookups] = await Promise.all([
        db.prepare("SELECT COUNT(*) AS count FROM monitor_tiktok_readings WHERE account_id = ? AND source = 'tikwm' AND recorded_at > ?")
          .bind(account.id, now - 86_400_000).first<{ count: number }>(),
        db.prepare("SELECT COUNT(*) AS count FROM monitor_tiktok_readings WHERE source = 'tikwm' AND recorded_at > ?")
          .bind(now - 86_400_000).first<{ count: number }>(),
      ]);
      if ((accountLookups?.count || 0) >= 10 || (siteLookups?.count || 0) >= 200) return apiJson({ error: "Live TikTok lookups are at today's limit. Enter the visible count manually." }, 429);
    }
    let saved = await db.prepare("SELECT id FROM monitor_tiktok_videos WHERE account_id = ? AND url = ?")
      .bind(account.id, video.url).first<{ id: string }>();
    if (saved) {
      const recent = await db.prepare("SELECT recorded_at AS recordedAt FROM monitor_tiktok_readings WHERE account_id = ? AND video_id = ? ORDER BY recorded_at DESC LIMIT 1")
        .bind(account.id, saved.id).first<{ recordedAt: number }>();
      if (recent && now - recent.recordedAt < 60_000) return apiJson({ error: "Wait one minute before recording this video again." }, 429);
    }
    if (!saved) {
      const total = await db.prepare("SELECT COUNT(*) AS count FROM monitor_tiktok_videos WHERE account_id = ?")
        .bind(account.id).first<{ count: number }>();
      if ((total?.count || 0) >= 25) return apiJson({ error: "Your TikTok log is full. Remove an old video before adding another." }, 429);
    }
    if (lookup) {
      try { views = await lookupTikwm(video.url); }
      catch (cause) {
        console.warn("TikWM lookup request failed:", cause instanceof Error ? cause.message : "unknown error");
        lookupFailure = cause instanceof Error && /^source-[a-z0-9-]+$/.test(cause.message) ? cause.message : "source-network-error";
        views = null;
      }
      if (views === null) return apiJson({ error: "Live lookup could not get a verified count for this video. Enter the visible views manually.", sourceStatus: lookupFailure }, 502);
    }
    if (!saved) {
      const id = crypto.randomUUID();
      await db.prepare("INSERT OR IGNORE INTO monitor_tiktok_videos (id, account_id, url, creator, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(id, account.id, video.url, video.creator, note, now).run();
      saved = await db.prepare("SELECT id FROM monitor_tiktok_videos WHERE account_id = ? AND url = ?")
        .bind(account.id, video.url).first<{ id: string }>();
    }
    if (!saved) throw new Error("Video save failed");
    await db.prepare("INSERT INTO monitor_tiktok_readings (id, account_id, video_id, views, source, recorded_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), account.id, saved.id, views, lookup ? "tikwm" : sourceHint, now).run();
    return apiJson({ ok: true, views, source: lookup ? "tikwm" : sourceHint }, 201);
  } catch { return apiJson({ error: "The view reading could not be saved." }, 503); }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to remove a video." }, 401);
  const raw = await request.text();
  if (raw.length > 100) return apiJson({ error: "Invalid video." }, 400);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid video." }, 400); }
  if (!body || typeof body.id !== "string" || !safeId(body.id)) return apiJson({ error: "Invalid video." }, 400);
  try {
    const result = await database().prepare("DELETE FROM monitor_tiktok_videos WHERE id = ? AND account_id = ?")
      .bind(body.id, account.id).run();
    return result.meta.changes ? apiJson({ ok: true }) : apiJson({ error: "Video not found." }, 404);
  } catch { return apiJson({ error: "Video could not be removed." }, 503); }
}
