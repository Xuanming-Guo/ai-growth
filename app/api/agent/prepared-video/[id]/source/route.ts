import { apiJson, database, safeId, sameOrigin, session } from "@/lib/server";
import { fetchPublicMedia, resolvePostMedia, selectedPostId } from "@/lib/public-post-media";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 100 || (await request.text()).length > 100) return apiJson({ error: "Request too large." }, 413);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Invalid video." }, 400);
  const visitor = session(request), db = database();
  try {
    const job = await db.prepare("SELECT handle, status, analysis_json AS analysisJson, script_json AS scriptJson FROM prepared_videos WHERE id = ? AND session_id = ?")
      .bind(id, visitor.id).first<{ handle: string; status: string; analysisJson: string | null; scriptJson: string | null }>();
    if (!job || (!job.scriptJson && !["client_inspect", "planning"].includes(job.status))) return apiJson({ error: "Video not found." }, 404);
    const videoId = selectedPostId(job.analysisJson);
    if (!videoId) return apiJson({ error: "No inspected source footage is available for this account yet. Upload a clip below to make your video." }, 422);
    // Per visitor rather than shared IP, so one venue does not exhaust everyone's downloads.
    const now = Date.now(), reset = now - 3_600_000;
    const rate = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
      .bind(`prepared-source:${visitor.id}`, now, reset, reset).first<{ attempts: number }>();
    if ((rate?.attempts || 0) > 8) return apiJson({ error: "You've reached the source download limit for this hour. You can still use your own clip below." }, 429);
    const source = await resolvePostMedia(job.handle, videoId);
    if (!source) return apiJson({ error: "This public post's footage could not be retrieved. Upload your original clip below; your research and draft are still available." }, 422);
    const sourceUrl = `https://www.tiktok.com/@${job.handle}/video/${videoId}`;
    if (source.kind === "video") {
      const media = await fetchPublicMedia(source.urls[0], source.kind);
      return new Response(media.bytes as BodyInit, { headers: { "content-type": media.type, "content-length": String(media.bytes.length), "cache-control": "no-store", "x-abg-source-url": sourceUrl, "x-content-type-options": "nosniff" } });
    }
    const images = [];
    for (const url of source.urls) {
      const media = await fetchPublicMedia(url, source.kind);
      let binary = "";
      for (let offset = 0; offset < media.bytes.length; offset += 8192) binary += String.fromCharCode(...media.bytes.subarray(offset, offset + 8192));
      images.push({ type: media.type, base64: btoa(binary) });
    }
    return apiJson({ kind: "slideshow", sourceUrl, images });
  } catch (cause) {
    console.warn("Prepared media retrieval failed:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ error: "The source footage is unavailable right now. Upload your original clip below to continue." }, 503);
  }
}
