import { apiJson, database, safeId, sameOrigin, session } from "@/lib/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Test not found." }, 404);
  const body = await request.json().catch(() => null) as { choice?: unknown } | null;
  const choice = body?.choice;
  if (choice !== "a" && choice !== "b" && choice !== "no") return apiJson({ error: "Choose an answer." }, 400);
  const visitor = session(request);
  const db = database();
  const duel = await db.prepare("SELECT a.session_id AS ownerSession, b.session_id AS challengerSession, duels.creator_b_id AS challengerId FROM duels JOIN creators a ON a.id = duels.creator_a_id LEFT JOIN creators b ON b.id = duels.creator_b_id WHERE duels.id = ?")
    .bind(id).first<{ ownerSession: string; challengerSession: string | null; challengerId: string | null }>();
  if (!duel) return apiJson({ error: "Test not found." }, 404);
  if (visitor.id === duel.ownerSession || visitor.id === duel.challengerSession) return apiJson({ error: "Creators cannot vote in their own test." }, 403);
  if (!duel.challengerId && choice === "b") return apiJson({ error: "There is no challenger yet." }, 400);
  const inserted = await db.prepare("INSERT OR IGNORE INTO votes (duel_id, session_id, phase, choice, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, visitor.id, duel.challengerId ? 1 : 0, choice, Date.now()).run();
  if (!inserted.meta.changes) {
    return apiJson({ error: "You have already voted from this browser." }, 409, visitor.cookie);
  }
  return apiJson({ ok: true }, 201, visitor.cookie);
}
