import { apiJson, bucket, database, safeId, sameOrigin, session } from "@/lib/server";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Test not found." }, 404);
  const visitor = session(request);
  const db = database();
  const duel = await db.prepare("SELECT d.id, d.prompt, d.parent_id AS parentId, d.hook_a AS hookA, d.hook_b AS hookB, d.caption_a AS captionA, d.caption_b AS captionB, d.creator_b_id AS challengerId, a.session_id AS sessionA, a.name AS nameA, a.email AS emailA, a.niche AS nicheA, b.session_id AS sessionB, b.name AS nameB, b.email AS emailB, b.niche AS nicheB FROM duels d JOIN creators a ON a.id = d.creator_a_id LEFT JOIN creators b ON b.id = d.creator_b_id WHERE d.id = ?")
    .bind(id).first<{ id: string; prompt: string; parentId: string | null; hookA: string; hookB: string | null; captionA: string; captionB: string; challengerId: string | null; sessionA: string; nameA: string; emailA: string; nicheA: string; sessionB: string | null; nameB: string | null; emailB: string | null; nicheB: string | null }>();
  if (!duel) return apiJson({ error: "Test not found." }, 404);
  const side = visitor.id === duel.sessionA ? "a" : visitor.id === duel.sessionB ? "b" : null;
  if (!side) return apiJson({ error: "Open this test in the browser where you created your clip." }, 403);
  const phase = duel.challengerId ? 1 : 0;
  const votes = await db.prepare("SELECT choice, COUNT(*) AS count FROM votes WHERE duel_id = ? AND phase = ? GROUP BY choice")
    .bind(id, phase).all<{ choice: string; count: number }>();
  const counts = Object.fromEntries((votes.results || []).map((row) => [row.choice, row.count]));
  return apiJson({ id, parentId: duel.parentId, prompt: duel.prompt, side, name: side === "a" ? duel.nameA : duel.nameB, email: side === "a" ? duel.emailA : duel.emailB, niche: side === "a" ? duel.nicheA : duel.nicheB, hook: side === "a" ? duel.hookA : duel.hookB, caption: side === "a" ? duel.captionA : duel.captionB, videoUrl: `/api/video/${id}/${side}`, feedback: { total: (counts.a || 0) + (counts.b || 0) + (counts.no || 0), votesFor: counts[side] || 0, neither: counts.no || 0, duel: Boolean(duel.challengerId) } });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Test not found." }, 404);
  const visitor = session(request);
  const db = database();
  const duel = await db.prepare("SELECT d.creator_a_id AS creatorA, d.creator_b_id AS creatorB, d.video_a_key AS videoA, d.video_b_key AS videoB, a.session_id AS ownerSession FROM duels d JOIN creators a ON a.id = d.creator_a_id WHERE d.id = ?")
    .bind(id).first<{ creatorA: string; creatorB: string | null; videoA: string; videoB: string | null; ownerSession: string }>();
  if (!duel) return apiJson({ error: "Test not found." }, 404);
  if (duel.ownerSession !== visitor.id) return apiJson({ error: "Only the creator can delete this test from their browser." }, 403);
  await bucket().delete([duel.videoA, ...(duel.videoB ? [duel.videoB] : [])]);
  await db.batch([
    db.prepare("DELETE FROM votes WHERE duel_id = ?").bind(id),
    db.prepare("UPDATE duels SET parent_id = NULL WHERE parent_id = ?").bind(id),
    db.prepare("DELETE FROM duels WHERE id = ?").bind(id),
    db.prepare("DELETE FROM creators WHERE id = ? OR id = ?").bind(duel.creatorA, duel.creatorB || ""),
  ]);
  return apiJson({ ok: true });
}
