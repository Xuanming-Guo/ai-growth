import { getAccount } from "@/lib/auth";
import { bucket, database, safeId } from "@/lib/server";

/** Only the approved creator can preview or download this campaign cut. */
export async function GET(request: Request, context: { params: Promise<{ videoId: string }> }) {
  const account = await getAccount(request);
  const videoId = (await context.params).videoId;
  if (!account || !safeId(videoId)) return new Response("Not found", { status: 404 });
  const row = await database().prepare(`SELECT v.video_key AS videoKey FROM campaign_videos cv
    JOIN campaign_applications a ON a.campaign_id = cv.campaign_id AND a.account_id = cv.account_id
    JOIN prepared_videos v ON v.id = cv.video_id
    WHERE cv.video_id = ? AND cv.account_id = ? AND a.status = 'approved' AND v.status = 'ready' AND v.video_key IS NOT NULL`)
    .bind(videoId, account.id).first<{ videoKey: string }>();
  if (!row) return new Response("Not found", { status: 404 });
  const storage = bucket();
  const head = await storage.head(row.videoKey);
  if (!head) return new Response("Not found", { status: 404 });
  const match = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  let range: { offset: number; length: number } | undefined;
  if (match) {
    const start = Number(match[1]), end = match[2] ? Number(match[2]) : head.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= head.size || end < start)
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}` } });
    range = { offset: start, length: Math.min(end, head.size - 1) - start + 1 };
  }
  const video = await storage.get(row.videoKey, range ? { range } : undefined);
  if (!video) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": "video/mp4", "content-length": String(range?.length ?? head.size),
    "accept-ranges": "bytes", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  if (new URL(request.url).searchParams.get("download") === "1")
    headers.set("content-disposition", 'attachment; filename="abg-campaign-video.mp4"');
  return new Response(video.body, { status: range ? 206 : 200, headers });
}
