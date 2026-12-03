import { newTrackingToken, trackingTokenHash, trackingUrl } from "@/lib/project-access";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { projectOwner } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  const visitor = await projectOwner(request);
  const token = newTrackingToken();
  const hash = await trackingTokenHash(token);
  const updated = await database().prepare("UPDATE projects SET manage_token_hash = ? WHERE id = ? AND session_id = ?")
    .bind(hash, id, visitor.id).run();
  if (!updated.meta.changes) return apiJson({ error: "Only the creator can make a private tracking link." }, 403);
  return apiJson({ trackingUrl: trackingUrl(new URL(request.url).origin, id, token) }, 200, visitor.cookie);
}
