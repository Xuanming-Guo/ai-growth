import { apiJson, bucket, database, emailField, optionalTextField, safeId, sameOrigin, session, textField, validVideoSignature, videoField, videoKey } from "@/lib/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 32 * 1024 * 1024) return apiJson({ error: "Video must be under 30 MB." }, 413);
  const form = await request.formData().catch(() => null);
  if (!form) return apiJson({ error: "Could not read the form." }, 400);
  const name = textField(form, "name", 60);
  const email = emailField(form);
  const niche = textField(form, "niche", 60);
  const prompt = textField(form, "prompt", 180);
  const hook = textField(form, "hook", 180);
  const caption = optionalTextField(form, "caption", 400);
  const parentValue = form.get("parentId");
  const parentId = typeof parentValue === "string" && parentValue ? parentValue : null;
  const video = videoField(form);
  if (!name || !email || !niche || !prompt || !hook || !video) return apiJson({ error: "Add your details and a video under 30 MB (MP4, MOV or WebM)." }, 400);
  if (caption === null) return apiJson({ error: "Keep your caption under 400 characters." }, 400);
  if (parentId && !safeId(parentId)) return apiJson({ error: "Previous test not found." }, 400);
  if (!(await validVideoSignature(video))) return apiJson({ error: "This file does not appear to be a valid MP4, MOV or WebM video." }, 400);

  const visitor = session(request);
  const db = database();
  const recent = await db.prepare("SELECT COUNT(*) AS count FROM duels JOIN creators ON creators.id = duels.creator_a_id WHERE creators.session_id = ? AND duels.created_at > ?")
    .bind(visitor.id, Date.now() - 60 * 60 * 1000).first<{ count: number }>();
  if ((recent?.count ?? 0) >= 8) return apiJson({ error: "Please wait before starting more tests." }, 429, visitor.cookie);
  if (parentId) {
    const parent = await db.prepare("SELECT 1 AS allowed FROM duels d JOIN creators a ON a.id = d.creator_a_id LEFT JOIN creators b ON b.id = d.creator_b_id WHERE d.id = ? AND (a.session_id = ? OR b.session_id = ?)")
      .bind(parentId, visitor.id, visitor.id).first<{ allowed: number }>();
    if (!parent) return apiJson({ error: "Only a creator of the previous test can revise it." }, 403, visitor.cookie);
  }

  const id = crypto.randomUUID();
  const creatorId = crypto.randomUUID();
  const key = videoKey(id, "a", video.type);
  await bucket().put(key, video, { httpMetadata: { contentType: video.type }, customMetadata: { owner: creatorId } });
  try {
    await db.batch([
      db.prepare("INSERT INTO creators (id, session_id, name, email, niche, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(creatorId, visitor.id, name, email, niche, Date.now()),
      db.prepare("INSERT INTO duels (id, parent_id, creator_a_id, prompt, hook_a, caption_a, video_a_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, parentId, creatorId, prompt, hook, caption, key, Date.now()),
    ]);
  } catch (error) {
    await bucket().delete(key);
    throw error;
  }
  return apiJson({ id, url: `${new URL(request.url).origin}/duel/${id}` }, 201, visitor.cookie);
}

export async function GET(request: Request) {
  const visitor = session(request);
  if (!request.headers.get("cookie")?.includes("sw_session=")) return apiJson({ duels: [] });
  const rows = await database().prepare("SELECT duels.id, duels.parent_id AS parentId, duels.prompt, duels.created_at AS createdAt, duels.creator_b_id IS NOT NULL AS hasChallenger, (SELECT COUNT(*) FROM votes WHERE votes.duel_id = duels.id AND votes.phase = CASE WHEN duels.creator_b_id IS NULL THEN 0 ELSE 1 END) AS votes FROM duels WHERE duels.creator_a_id IN (SELECT id FROM creators WHERE session_id = ?) OR duels.creator_b_id IN (SELECT id FROM creators WHERE session_id = ?) ORDER BY duels.created_at DESC LIMIT 20")
    .bind(visitor.id, visitor.id).all();
  return apiJson({ duels: rows.results });
}
