import { apiJson, database, sameOrigin, session } from "@/lib/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 256) return apiJson({ error: "Invalid export event." }, 413);
  const body = await request.json().catch(() => null) as { id?: unknown } | null;
  const id = body?.id;
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return apiJson({ error: "Invalid export event." }, 400);
  const visitor = session(request);
  const db = database();
  const now = Date.now();
  // A retry reuses its ID and should not inflate the number of exports.
  const result = await db.prepare("INSERT OR IGNORE INTO export_events (id, session_id, created_at) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM export_events WHERE session_id = ? AND created_at > ?) < 12")
    .bind(id, visitor.id, now, visitor.id, now - 3_600_000).run();
  return apiJson({ recorded: Boolean(result.meta.changes) }, 200, visitor.cookie);
}
