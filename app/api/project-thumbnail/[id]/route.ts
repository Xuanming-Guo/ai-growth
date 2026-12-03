import { bucket, database, safeId } from "@/lib/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!safeId(id)) return new Response("Not found", { status: 404 });
  const row = await database().prepare("SELECT thumbnail_key AS thumbnailKey FROM projects WHERE id = ?")
    .bind(id).first<{ thumbnailKey: string | null }>();
  if (!row?.thumbnailKey) return new Response("Not found", { status: 404 });
  const image = await bucket().get(row.thumbnailKey);
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(image.body, { headers: {
    "content-type": "image/jpeg", "content-length": String(image.size),
    "cache-control": "public, max-age=60", "x-content-type-options": "nosniff",
  } });
}
