import { apiJson, bucket, database, emailField, optionalTextField, safeId, sameOrigin, session, textField, validVideoSignature, videoField, videoKey } from "@/lib/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 32 * 1024 * 1024) return apiJson({ error: "Video must be under 30 MB." }, 413);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Test not found." }, 404);
  const form = await request.formData().catch(() => null);
  if (!form) return apiJson({ error: "Could not read the form." }, 400);
  const name = textField(form, "name", 60);
  const email = emailField(form);
  const hook = textField(form, "hook", 180);
  const caption = optionalTextField(form, "caption", 400);
  const video = videoField(form);
  if (!name || !email || !hook || !video) return apiJson({ error: "Add your details and a video under 30 MB (MP4, MOV or WebM)." }, 400);
  if (caption === null) return apiJson({ error: "Keep your caption under 400 characters." }, 400);
  if (!(await validVideoSignature(video))) return apiJson({ error: "This file does not appear to be a valid MP4, MOV or WebM video." }, 400);
  const visitor = session(request);
  const db = database();
  const duel = await db.prepare("SELECT duels.creator_b_id AS challengerId, creators.session_id AS ownerSession, creators.niche AS niche FROM duels JOIN creators ON creators.id = duels.creator_a_id WHERE duels.id = ?")
    .bind(id).first<{ challengerId: string | null; ownerSession: string; niche: string }>();
  if (!duel) return apiJson({ error: "Test not found." }, 404);
  if (duel.challengerId) return apiJson({ error: "This duel already has a challenger." }, 409);
  if (duel.ownerSession === visitor.id) return apiJson({ error: "Invite a friend from another device to join." }, 400);
  const creatorId = crypto.randomUUID();
  const key = videoKey(id, "b", video.type);
  await bucket().put(key, video, { httpMetadata: { contentType: video.type }, customMetadata: { owner: creatorId } });
  try {
    await db.prepare("INSERT INTO creators (id, session_id, name, email, niche, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(creatorId, visitor.id, name, email, duel.niche, Date.now()).run();
    const update = await db.prepare("UPDATE duels SET creator_b_id = ?, hook_b = ?, caption_b = ?, video_b_key = ? WHERE id = ? AND creator_b_id IS NULL")
      .bind(creatorId, hook, caption, key, id).run();
    if (!update.meta.changes) {
      await db.prepare("DELETE FROM creators WHERE id = ?").bind(creatorId).run();
      await bucket().delete(key);
      return apiJson({ error: "Someone joined first. Start a new duel together." }, 409, visitor.cookie);
    }
  } catch (error) {
    await bucket().delete(key);
    await db.prepare("DELETE FROM creators WHERE id = ? AND NOT EXISTS (SELECT 1 FROM duels WHERE creator_b_id = ?)").bind(creatorId, creatorId).run().catch(() => {});
    throw error;
  }
  return apiJson({ id }, 201, visitor.cookie);
}
