/** Public media resolution is deliberately limited to a job's selected TikTok post. */
const cdnHosts = ["tiktokcdn.com", "tiktokcdn-eu.com", "tiktokcdn-us.com", "tiktokcdn-in.com", "tiktokcdn-jp.com", "tiktokcdn-sg.com", "tiktokcdn-alisg.com", "tiktokv.com", "byteimg.com", "ibyteimg.com", "ibytedtos.com", "byteoversea.com", "tikwm.com"];
const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export type PostMedia = { kind: "video" | "slideshow"; urls: string[] };

export function allowedMediaUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 8000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && cdnHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch { return false; }
}

export function selectedPostId(analysisJson: string | null): string | null {
  try {
    const analysis = JSON.parse(analysisJson || "null") as { sourceVideos?: { videoId?: unknown }[] } | null;
    const id = analysis?.sourceVideos?.[0]?.videoId;
    return typeof id === "string" && /^\d{10,24}$/.test(id) ? id : null;
  } catch { return null; }
}

export function sampleImageUrls(urls: unknown[]): string[] {
  if (!urls.length) return [];
  // Match the opening/middle/ending frames used by the visual analysis.
  return [...new Set([0, Math.floor((urls.length - 1) / 2), urls.length - 1])]
    .map((index) => urls[index]).filter(allowedMediaUrl);
}

type PublicItem = { id?: unknown; author?: { uniqueId?: unknown }; video?: { playAddr?: unknown; downloadAddr?: unknown }; imagePost?: { images?: { imageURL?: { urlList?: unknown[] } }[] } };
export function parsePostMedia(item: PublicItem, handle: string, videoId: string): PostMedia | null {
  if (String(item?.id) !== videoId || typeof item.author?.uniqueId !== "string" || item.author.uniqueId.toLowerCase() !== handle.toLowerCase()) return null;
  const images = item.imagePost?.images;
  if (Array.isArray(images) && images.length) {
    const urls = sampleImageUrls(images.map((image) => image.imageURL?.urlList?.find(allowedMediaUrl)));
    return urls.length ? { kind: "slideshow", urls } : null;
  }
  const play = item.video?.playAddr;
  const candidates = typeof play === "object" && play !== null && "urlList" in play ? (play as { urlList: unknown }).urlList : [play, item.video?.downloadAddr];
  const url = Array.isArray(candidates) ? candidates.find(allowedMediaUrl) : null;
  return url ? { kind: "video", urls: [url] } : null;
}

export function parseTikwmMedia(value: unknown, handle: string, videoId: string): PostMedia | null {
  const result = value as { code?: unknown; data?: { id?: unknown; author?: { unique_id?: unknown }; play?: unknown; images?: unknown[] } } | null;
  const data = result?.data;
  if (result?.code !== 0 || !data || String(data.id) !== videoId || typeof data.author?.unique_id !== "string" || data.author.unique_id.toLowerCase() !== handle.toLowerCase()) return null;
  if (Array.isArray(data.images) && data.images.length) {
    const urls = sampleImageUrls(data.images);
    return urls.length ? { kind: "slideshow", urls } : null;
  }
  return allowedMediaUrl(data.play) ? { kind: "video", urls: [data.play] } : null;
}

export async function boundedMediaBody(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.ok || Number(response.headers.get("content-length")) > limit) throw new Error("Public media is unavailable or too large.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Public media response was empty.");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length;
      if (size > limit) throw new Error("Public media exceeded the size limit.");
      chunks.push(value);
    }
  } catch (cause) { await reader.cancel().catch(() => {}); throw cause; }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export async function resolvePostMedia(handle: string, videoId: string): Promise<PostMedia | null> {
  if (!/^[a-zA-Z0-9._]{2,24}$/.test(handle) || !/^\d{10,24}$/.test(videoId)) return null;
  const pageUrl = `https://www.tiktok.com/@${handle}/video/${videoId}`;
  try {
    const response = await fetch(pageUrl, { headers: { "user-agent": userAgent, accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(7000) });
    const html = new TextDecoder().decode(await boundedMediaBody(response, 2_000_000));
    const match = /<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
    if (match) {
      const item = JSON.parse(match[1])?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
      const media = item && parsePostMedia(item, handle, videoId);
      if (media) return media;
    }
  } catch { /* Try the bounded public fallback; never bypass a challenge. */ }
  try {
    const response = await fetch(`https://www.tikwm.com/api/?${new URLSearchParams({ url: pageUrl })}`, { headers: { "user-agent": userAgent, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(8000) });
    return parseTikwmMedia(JSON.parse(new TextDecoder().decode(await boundedMediaBody(response, 1_000_000))), handle, videoId);
  } catch { return null; }
}

export async function fetchPublicMedia(url: string, kind: "video" | "slideshow"): Promise<{ bytes: Uint8Array; type: string }> {
  for (let hop = 0; hop < 3; hop++) {
    if (!allowedMediaUrl(url)) throw new Error("Unexpected media host.");
    const response = await fetch(url, { headers: { "user-agent": userAgent, referer: "https://www.tiktok.com/", accept: kind === "video" ? "video/mp4" : "image/*" }, redirect: "manual", signal: AbortSignal.timeout(12_000) });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location"); await response.body?.cancel();
      if (!next) throw new Error("Media redirect was empty.");
      url = new URL(next, url).href; continue;
    }
    const bytes = await boundedMediaBody(response, kind === "video" ? 20_000_000 : 3_000_000);
    const mp4 = bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = bytes[0] === 137 && String.fromCharCode(...bytes.slice(1, 4)) === "PNG";
    const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if (kind === "video" && mp4) return { bytes, type: "video/mp4" };
    if (kind === "slideshow" && (jpeg || png || webp)) return { bytes, type: jpeg ? "image/jpeg" : png ? "image/png" : "image/webp" };
    throw new Error("The public source was not a supported media file.");
  }
  throw new Error("Too many public media redirects.");
}
