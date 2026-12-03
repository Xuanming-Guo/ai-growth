import { getAccount } from "@/lib/auth";
import { bucket, database, safeId } from "@/lib/server";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccount(request);
  const id = (await context.params).id;
  if (!account || !safeId(id)) return new Response("Not found", { status: 404 });
  const row = await database().prepare("SELECT video_key AS videoKey, video_type AS videoType FROM strategy_videos WHERE id = ? AND account_id = ?")
    .bind(id, account.id).first<{ videoKey: string; videoType: string }>();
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
  const object = await storage.get(row.videoKey, range ? { range } : undefined);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": row.videoType, "content-length": String(range?.length ?? head.size), "accept-ranges": "bytes", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
  if (new URL(request.url).searchParams.get("download") === "1") headers.set("content-disposition", `attachment; filename="sendwise-review.${row.videoType === "video/webm" ? "webm" : row.videoType === "video/quicktime" ? "mov" : "mp4"}"`);
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
