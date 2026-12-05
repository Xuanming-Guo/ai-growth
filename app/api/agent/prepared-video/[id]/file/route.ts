import { bucket, database, safeId, session } from "@/lib/server";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!safeId(id)) return new Response("Not found", { status: 404 });
  const visitor = session(request);
  const row = await database().prepare("SELECT video_key AS videoKey FROM prepared_videos WHERE id = ? AND session_id = ? AND status = 'ready' AND video_key IS NOT NULL")
    .bind(id, visitor.id).first<{ videoKey: string }>();
  if (!row) return new Response("Not found", { status: 404 });
  const storage = bucket(), head = await storage.head(row.videoKey);
  if (!head) return new Response("Not found", { status: 404 });
  const match = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  let range: { offset: number; length: number } | undefined;
  if (match) {
    const start = Number(match[1]), end = match[2] ? Number(match[2]) : head.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= head.size || end < start) return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}` } });
    range = { offset: start, length: Math.min(end, head.size - 1) - start + 1 };
  }
  const video = await storage.get(row.videoKey, range ? { range } : undefined);
  if (!video) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": "video/mp4", "content-length": String(range?.length ?? head.size), "accept-ranges": "bytes", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  if (new URL(request.url).searchParams.get("download") === "1") headers.set("content-disposition", 'attachment; filename="abg-ready-to-post.mp4"');
  return new Response(video.body, { status: range ? 206 : 200, headers });
}
