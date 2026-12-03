import { apiJson, database, sameOrigin } from "@/lib/server";
import { projectOwner } from "@/lib/auth";
import { instagramConfigured } from "@/lib/instagram";

export async function GET(request: Request) {
  if (!instagramConfigured()) return apiJson({ configured: false, connected: false });
  if (!request.headers.get("cookie")?.includes("sw_session=") && !request.headers.get("cookie")?.includes("sw_auth=")) return apiJson({ configured: true, connected: false });
  const visitor = await projectOwner(request);
  const row = await database().prepare("SELECT username, token_expires_at AS expiresAt FROM instagram_connections WHERE session_id = ?").bind(visitor.id).first<{ username: string; expiresAt: number }>();
  return apiJson({ configured: true, connected: Boolean(row && row.expiresAt > Date.now()), username: row?.username ?? null, expiresAt: row?.expiresAt ?? null });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (!request.headers.get("cookie")?.includes("sw_session=") && !request.headers.get("cookie")?.includes("sw_auth=")) return apiJson({ ok: true });
  const id = (await projectOwner(request)).id;
  const db = database();
  await db.prepare("UPDATE projects SET meta_media_id = NULL, meta_synced_at = NULL WHERE session_id = ?").bind(id).run();
  await db.prepare("DELETE FROM instagram_connections WHERE session_id = ?").bind(id).run();
  return apiJson({ ok: true });
}
