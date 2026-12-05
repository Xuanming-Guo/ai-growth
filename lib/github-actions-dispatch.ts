const scanDispatchUrl = "https://api.github.com/repos/Xuanming-Guo/ai-growth/actions/workflows/tiktok-monitor.yml/dispatches";

/** Start the public scanner when a profile is queued; the scheduled run remains a fallback. */
export async function dispatchPublicTikTokScan(token: string | undefined, send: typeof fetch = fetch): Promise<boolean> {
  if (!token?.trim()) return false;
  try {
    const response = await send(scanDispatchUrl, {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token.trim()}`,
        "content-type": "application/json",
        "user-agent": "abg-public-tiktok-scanner",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main" }),
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    return response.status === 200 || response.status === 204;
  } catch {
    // A dispatch failure leaves the database job queued for the scheduled scanner.
    return false;
  }
}
