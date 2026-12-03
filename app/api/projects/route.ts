import { apiJson, bucket, database, safeId, sameOrigin, session, textField, validVideoSignature, videoField } from "@/lib/server";
import { getAccount, projectOwner } from "@/lib/auth";
import { editSchema, storyboardSchema, validEdit } from "@/lib/storyboard";
import { newTrackingToken, trackingTokenHash, trackingUrl } from "@/lib/project-access";

export async function GET(request: Request) {
  if (!request.headers.get("cookie")?.includes("sw_session=") && !request.headers.get("cookie")?.includes("sw_auth=")) return apiJson({ projects: [] });
  const visitor = await projectOwner(request);
  const rows = await database().prepare("SELECT id, title, goal, instagram_url AS instagramUrl, reported_views AS reportedViews, verified_views AS verifiedViews, COALESCE(verified_views, reported_views) AS viewCount, metric_source AS metricSource, created_at AS createdAt FROM projects WHERE session_id = ? ORDER BY created_at DESC LIMIT 30").bind(visitor.id).all();
  return apiJson({ projects: rows.results });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 32 * 1024 * 1024) return apiJson({ error: "The finished video must be under 30 MB." }, 413);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to save your Reel." }, 401);
  const form = await request.formData().catch(() => null);
  if (!form) return apiJson({ error: "Could not read your Reel." }, 400);
  const name = account.name, email = account.email, goal = textField(form, "goal", 500);
  const video = videoField(form);
  const thumbnail = form.get("thumbnail");
  let storyboard: ReturnType<typeof storyboardSchema.safeParse>;
  let edit: ReturnType<typeof editSchema.safeParse>;
  try { storyboard = storyboardSchema.safeParse(JSON.parse(String(form.get("storyboard")))); edit = editSchema.safeParse(JSON.parse(String(form.get("edit")))); }
  catch { return apiJson({ error: "The edit plan is incomplete." }, 400); }
  if (!name || !email || !goal || !video || !storyboard.success || !edit.success || !validEdit(edit.data, Array(storyboard.data.shots.length).fill(120))) return apiJson({ error: "Add a valid filming plan, edit, and finished video." }, 400);
  if (!(await validVideoSignature(video))) return apiJson({ error: "The finished file is not a valid MP4, MOV, or WebM video." }, 400);
  const visitor = { id: account.id, cookie: session(request).cookie };
  const db = database();
  let experimentParentId: string | null = null;
  const experimentCandidate = form.get("experimentParentId");
  if (typeof experimentCandidate === "string" && safeId(experimentCandidate)) {
    const parent = await db.prepare("SELECT id FROM projects WHERE id = ? AND session_id = ? AND lower(trim(goal)) = lower(trim(?)) AND instagram_url IS NOT NULL AND COALESCE(verified_views, reported_views) IS NOT NULL")
      .bind(experimentCandidate, visitor.id, goal).first<{ id: string }>();
    experimentParentId = parent?.id || null;
  }
  const recent = await db.prepare("SELECT COUNT(*) AS count FROM projects WHERE session_id = ? AND created_at > ?").bind(visitor.id, Date.now() - 3_600_000).first<{ count: number }>();
  if ((recent?.count || 0) >= 8) return apiJson({ error: "Please wait before saving more Reels." }, 429, visitor.cookie);
  let referredByProjectId: string | null = null;
  const candidate = form.get("referrerProjectId");
  if (typeof candidate === "string" && safeId(candidate)) {
    const alreadyCreated = await db.prepare("SELECT 1 FROM projects WHERE session_id = ? LIMIT 1").bind(visitor.id).first();
    if (!alreadyCreated) {
      const source = await db.prepare("SELECT session_id AS sessionId FROM projects WHERE id = ?").bind(candidate).first<{ sessionId: string }>();
      if (source && source.sessionId !== visitor.id) referredByProjectId = candidate;
    }
  }
  const id = crypto.randomUUID();
  const trackingToken = newTrackingToken();
  const manageTokenHash = await trackingTokenHash(trackingToken);
  const ext = video.type === "video/webm" ? "webm" : video.type === "video/quicktime" ? "mov" : "mp4";
  const key = `projects/${id}/${crypto.randomUUID()}.${ext}`;
  await bucket().put(key, video, { httpMetadata: { contentType: video.type } });
  let thumbnailKey: string | null = null;
  if (thumbnail instanceof File && thumbnail.type === "image/jpeg" && thumbnail.size > 0 && thumbnail.size <= 250_000) {
    const header = new Uint8Array(await thumbnail.slice(0, 3).arrayBuffer());
    if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      thumbnailKey = `projects/${id}/${crypto.randomUUID()}.jpg`;
      try { await bucket().put(thumbnailKey, thumbnail, { httpMetadata: { contentType: "image/jpeg" } }); }
      catch { await bucket().delete(thumbnailKey).catch(() => {}); thumbnailKey = null; }
    }
  }
  try {
    await db.prepare("INSERT INTO projects (id, session_id, name, email, goal, title, caption, storyboard_json, edit_json, video_key, video_type, thumbnail_key, manage_token_hash, referred_by_project_id, experiment_parent_id, metric_source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', ?)")
      .bind(id, visitor.id, name, email, goal, storyboard.data.title, storyboard.data.caption, JSON.stringify(storyboard.data), JSON.stringify(edit.data), key, video.type, thumbnailKey, manageTokenHash, referredByProjectId, experimentParentId, Date.now()).run();
  } catch (error) { await bucket().delete(key); if (thumbnailKey) await bucket().delete(thumbnailKey); throw error; }
  const origin = new URL(request.url).origin;
  return apiJson({ id, url: `${origin}/reel/${id}`, trackingUrl: trackingUrl(origin, id, trackingToken) }, 201, visitor.cookie);
}
