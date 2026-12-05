export function canonicalTiktokVideo(value: unknown): { url: string; creator: string } | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" || !["www.tiktok.com", "tiktok.com", "m.tiktok.com"].includes(parsed.hostname.toLowerCase())) return null;
    const match = /^\/@([a-zA-Z0-9._]{1,24})\/video\/(\d{12,24})\/?$/.exec(parsed.pathname);
    if (!match) return null;
    return { url: `https://www.tiktok.com/@${match[1]}/video/${match[2]}`, creator: `@${match[1]}` };
  } catch { return null; }
}

export function viewReading(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100_000_000_000) return null;
  return value;
}

export function tikwmViews(value: unknown, expectedVideoId: string): number | null {
  if (!value || typeof value !== "object") return null;
  const result = value as { code?: unknown; data?: { id?: unknown; play_count?: unknown } };
  if (result.code !== 0 || String(result.data?.id) !== expectedVideoId) return null;
  return viewReading(result.data?.play_count);
}

export async function lookupTikwm(url: string): Promise<number> {
  const video = canonicalTiktokVideo(url);
  if (!video) throw new Error("source-invalid-url");
  const videoId = video.url.split("/").pop()!;
  const endpoint = new URL("https://www.tikwm.com/api/");
  endpoint.searchParams.set("url", video.url);
  const response = await fetch(endpoint, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`source-http-${response.status}`);
  if (!(response.headers.get("content-type") || "").includes("json")) throw new Error("source-non-json");
  if (Number(response.headers.get("content-length") || 0) > 200_000) throw new Error("source-too-large");
  const body = await response.text();
  if (body.length > 200_000) throw new Error("source-too-large");
  try {
    const parsed = JSON.parse(body);
    if (parsed?.code !== 0) throw new Error(`source-api-code-${Number.isInteger(parsed?.code) ? parsed.code : "unknown"}`);
    if (String(parsed?.data?.id) !== videoId) throw new Error("source-id-mismatch");
    const views = tikwmViews(parsed, videoId);
    if (views === null) throw new Error("source-no-valid-count");
    return views;
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith("source-")) throw cause;
    throw new Error("source-invalid-json");
  }
}
