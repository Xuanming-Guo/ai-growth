import { trackingTokenHash } from "@/lib/project-access";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { projectOwner } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  if (Number(request.headers.get("content-length")) > 256) return apiJson({ error: "Invalid private link." }, 400);
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const hash = typeof body?.token === "string" ? await trackingTokenHash(body.token) : null;
  if (!hash) return apiJson({ error: "Invalid private link." }, 400);
  const visitor = await projectOwner(request);
  const updated = await database().prepare("UPDATE projects SET session_id = ? WHERE id = ? AND manage_token_hash = ?")
    .bind(visitor.id, id, hash).run();
  if (!updated.meta.changes) return apiJson({ error: "This private link has expired. Ask the creator for a new one." }, 403);
  return apiJson({ ok: true }, 200, visitor.cookie);
}
