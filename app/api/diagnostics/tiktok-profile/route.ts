import { apiJson, database, sameOrigin } from "@/lib/server";

const handles = new Set(["mouse_house06", "accelerateme.co"]);
const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function boundedText(response: Response, limit: number): Promise<{ text: string; bytes: number; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) return { text: "", bytes: 0, truncated: false };
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) { await reader.cancel(); return { text: "", bytes, truncated: true }; }
    text += decoder.decode(value, { stream: true });
  }
  return { text: text + decoder.decode(), bytes, truncated: false };
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 100) return apiJson({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 100) return apiJson({ error: "Request too large." }, 413);
  let handle: unknown;
  try { handle = (JSON.parse(raw) as { handle?: unknown }).handle; }
  catch { return apiJson({ error: "Invalid request." }, 400); }
  if (typeof handle !== "string" || !handles.has(handle)) return apiJson({ error: "Handle is outside the diagnostic allowlist." }, 400);

  try {
    const now = Date.now();
    const usage = await database().prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(`tiktok_edge_probe:${new Date(now).toISOString().slice(0, 10)}`, now).first<{ attempts: number }>();
    if ((usage?.attempts || 0) > 10) return apiJson({ error: "Diagnostic limit reached." }, 429);

    const profile = await fetch(`https://www.tiktok.com/@${handle}`, {
      headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml", "accept-language": "en-GB,en;q=0.9" },
      redirect: "manual", signal: AbortSignal.timeout(7000),
    });
    const html = await boundedText(profile, 2_000_000);
    const result: Record<string, unknown> = {
      handle, profileStatus: profile.status, profileType: profile.headers.get("content-type")?.split(";")[0] || "",
      profileBytes: html.bytes, profileTruncated: html.truncated,
    };
    if (!profile.ok || html.truncated) return apiJson(result);

    const script = /<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html.text);
    result.hasRehydration = Boolean(script);
    if (!script) return apiJson(result);
    let detail: { userInfo?: { user?: { secUid?: string }; stats?: { videoCount?: number }; itemList?: unknown[] } } | undefined;
    try {
      const data = JSON.parse(script[1]) as { __DEFAULT_SCOPE__?: { "webapp.user-detail"?: typeof detail } };
      detail = data.__DEFAULT_SCOPE__?.["webapp.user-detail"];
    } catch { result.invalidRehydration = true; return apiJson(result); }
    const secUid = detail?.userInfo?.user?.secUid;
    result.hasSecUid = typeof secUid === "string" && /^MS4wLjABAAAA[A-Za-z0-9_-]{64}$/.test(secUid);
    result.profilePostCount = Array.isArray(detail?.userInfo?.itemList) ? detail.userInfo.itemList.length : 0;
    result.reportedVideoCount = detail?.userInfo?.stats?.videoCount ?? null;
    if (!result.hasSecUid || !secUid) return apiJson(result);

    // One bounded probe of the same public listing endpoint used by yt-dlp.
    const query = new URLSearchParams({
      aid: "1988", app_name: "tiktok_web", browser_language: "en-US", browser_name: "Mozilla", browser_platform: "Win32",
      count: "15", cursor: String(now), device_id: String(7250000000000000000 + Math.floor(Math.random() * 1_000_000_000)),
      device_platform: "web_pc", from_page: "user", secUid, type: "1", verifyFp: `verify_${Math.random().toString(16).slice(2, 9)}`,
    });
    const listing = await fetch(`https://www.tiktok.com/api/creator/item_list/?${query}`, {
      headers: { "user-agent": userAgent, accept: "application/json", referer: `https://www.tiktok.com/@${handle}` },
      redirect: "manual", signal: AbortSignal.timeout(7000),
    });
    const body = await boundedText(listing, 500_000);
    result.listStatus = listing.status;
    result.listType = listing.headers.get("content-type")?.split(";")[0] || "";
    result.listBytes = body.bytes;
    result.listTruncated = body.truncated;
    if (!listing.ok || body.truncated) return apiJson(result);
    try {
      const parsed = JSON.parse(body.text) as { itemList?: { id?: string }[]; statusCode?: number; hasMorePrevious?: boolean };
      result.listStatusCode = parsed.statusCode ?? null;
      result.listCount = Array.isArray(parsed.itemList) ? parsed.itemList.length : 0;
      result.sampleVideoIds = Array.isArray(parsed.itemList) ? parsed.itemList.slice(0, 3).map((item) => item.id).filter((id) => typeof id === "string" && /^\d{10,24}$/.test(id)) : [];
      result.hasMore = parsed.hasMorePrevious === true;
    } catch { result.invalidListJson = true; }
    return apiJson(result);
  } catch (cause) {
    const reason = cause instanceof Error && cause.name === "TimeoutError" ? "timeout" : "network_or_parse_failure";
    return apiJson({ handle, error: reason }, 502);
  }
}
