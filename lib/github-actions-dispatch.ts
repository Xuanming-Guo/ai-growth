/** Start the public scanner when a profile is queued; the scheduled run remains a fallback. */
export async function dispatchPublicTikTokScan(token: string | undefined, send: typeof fetch = fetch): Promise<boolean> {
  return dispatchWorkflow("tiktok-monitor.yml", token, send);
}

/** Rendering has a separate queue so a long profile scan cannot block an MP4. */
export async function dispatchPreparedVideo(token: string | undefined, send: typeof fetch = fetch): Promise<boolean> {
  return dispatchWorkflow("prepared-video.yml", token, send);
}

async function dispatchWorkflow(workflow: "tiktok-monitor.yml" | "prepared-video.yml", token: string | undefined, send: typeof fetch): Promise<boolean> {
  if (!token?.trim()) return false;
  try {
    const response = await send(`https://api.github.com/repos/Xuanming-Guo/ai-growth/actions/workflows/${workflow}/dispatches`, {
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
