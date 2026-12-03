import { bucket, database, safeId } from "@/lib/server";

export async function GET(request: Request, context: { params: Promise<{ id: string; side: string }> }) {
  const { id, side } = await context.params;
  if (!safeId(id) || (side !== "a" && side !== "b")) return new Response("Not found", { status: 404 });
  const duel = await database().prepare(`SELECT video_${side}_key AS videoKey FROM duels WHERE id = ?`).bind(id).first<{ videoKey: string | null }>();
  if (!duel?.videoKey) return new Response("Not found", { status: 404 });
  const storage = bucket();
  const head = await storage.head(duel.videoKey);
  if (!head) return new Response("Not found", { status: 404 });
  const rangeHeader = request.headers.get("range");
  const match = rangeHeader?.match(/^bytes=(\d+)-(\d*)$/);
  let range: { offset: number; length: number } | undefined;
  if (match) {
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : head.size - 1;
    if (start >= head.size || end < start) return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}` } });
    range = { offset: start, length: Math.min(end, head.size - 1) - start + 1 };
  }
  const object = await storage.get(duel.videoKey, range ? { range } : undefined);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "content-type": object.httpMetadata?.contentType || "video/mp4",
    "content-length": String(range?.length ?? head.size),
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=60",
    "x-content-type-options": "nosniff",
  });
  if (new URL(request.url).searchParams.get("download") === "1") {
    const extension = duel.videoKey.match(/\.(mp4|mov|webm)$/)?.[1] || "mp4";
    headers.set("content-disposition", `attachment; filename="sendwise-reel.${extension}"`);
  }
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
