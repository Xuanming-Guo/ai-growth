import { statsFor } from "@/lib/agent";
import { youtubePosts } from "@/lib/agent-data";
import { apiJson, sameOrigin } from "@/lib/server";

function youtubeHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim()
    .replace(/^https?:\/\/(?:www\.|m\.)?youtube\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
  return /^[a-z0-9._-]{3,30}$/.test(clean) ? clean : null;
}

function videoId(url: string): string {
  return /(?:youtu\.be\/|\/shorts\/|[?&]v=)([\w-]{11})/.exec(url)?.[1] || url;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const raw = await request.text();
  if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = youtubeHandle(typeof body === "object" && body && "handle" in body ? body.handle : null);
  if (!handle) return apiJson({ error: "Enter a valid YouTube handle." }, 400);

  try {
    const found = await youtubePosts(handle);
    if (!found.length) return apiJson({ status: "unavailable", handle, error: "We couldn't find recent public uploads for that YouTube handle." });
    const stats = statsFor("youtube", handle, found);
    const posts = found.map((post) => ({ videoId: videoId(post.url), url: post.url, caption: post.caption, views: post.views, postedAt: post.postedAt }));
    const best = stats?.best ? posts.find((post) => post.url === stats.best!.url) : null;
    return apiJson({
      status: "ready",
      handle,
      scannedAt: Date.now(),
      postCount: posts.length,
      listingFinished: true,
      posts,
      usualViews: stats?.usualViews ?? null,
      best: best ? { ...best, score: stats!.best!.score } : null,
      source: "recent uploads from YouTube's public channel feed; counts can change",
    });
  } catch (cause) {
    console.error("Public YouTube scan failed:", cause instanceof Error ? cause.message : "Unknown error");
    return apiJson({ error: "Public YouTube scan unavailable." }, 503);
  }
}
