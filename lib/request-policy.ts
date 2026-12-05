type Limit = { scope: string; max: number; windowMs: number };

const minute = 60_000;
const hour = 3_600_000;
const day = 86_400_000;

export function sameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return (origin === null || origin === new URL(request.url).origin) && (!fetchSite || fetchSite === "same-origin" || fetchSite === "none");
}

export function writeLimits(request: Request): Limit[] {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/") || ["GET", "HEAD", "OPTIONS"].includes(request.method)) return [];

  const limits: Limit[] = [{ scope: "write", max: 300, windowMs: minute }];
  if (["/api/plan", "/api/edit-plan", "/api/coach", "/api/transcribe", "/api/strategy/plans", "/api/pitch"].includes(pathname) || /^\/api\/projects\/[^/]+\/analyze$/.test(pathname) || /^\/api\/strategy\/plans\/[^/]+\/(revise|videos)$/.test(pathname)) {
    limits.push({ scope: "ai", max: 40, windowMs: minute });
  }
  if (request.method === "POST" && (pathname === "/api/projects" || pathname === "/api/duels" || /^\/api\/duels\/[^/]+\/join$/.test(pathname))) {
    limits.push({ scope: "upload-minute", max: 30, windowMs: minute }, { scope: "upload-day", max: 300, windowMs: day });
  }
  if (request.method === "POST" && pathname === "/api/interest") {
    // A generous IP cap leaves room for attendees sharing venue Wi-Fi.
    limits.push({ scope: "waitlist-hour", max: 120, windowMs: hour });
  }
  if (request.method === "POST" && pathname.startsWith("/api/billing/")) limits.push({ scope: "billing-hour", max: 12, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/scout") limits.push({ scope: "scout-hour", max: 60, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/agent/scan") limits.push({ scope: "agent-scan-hour", max: 6, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/agent/public-tiktok") limits.push({ scope: "public-scan-hour", max: 30, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/agent/post-draft") limits.push({ scope: "post-draft-hour", max: 4, windowMs: hour }, { scope: "ai", max: 40, windowMs: minute });
  if (request.method === "POST" && pathname === "/api/agent/prepared-video") limits.push({ scope: "prepared-video-hour", max: 100, windowMs: hour }, { scope: "ai", max: 40, windowMs: minute });
  if (request.method === "POST" && pathname === "/api/agent/prepared-video/leads") limits.push({ scope: "prepared-leads-hour", max: 100, windowMs: hour }, { scope: "ai", max: 40, windowMs: minute });
  if (request.method === "POST" && pathname === "/api/proof") limits.push({ scope: "proof-hour", max: 30, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/brands") limits.push({ scope: "brand-hour", max: 20, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/campaigns") limits.push({ scope: "campaign-create", max: 10, windowMs: hour });
  if (request.method === "POST" && /^\/api\/campaigns\/[^/]+\/(entries|verify)$/.test(pathname)) limits.push({ scope: "campaign-write", max: 30, windowMs: hour });
  // Token-guarded scan entry: a low cap keeps token guessing pointless.
  if (request.method === "POST" && pathname.startsWith("/api/trends")) limits.push({ scope: "trend-entry", max: 20, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/strategy/plans") limits.push({ scope: "strategy-create", max: 30, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/monitor/refresh") limits.push({ scope: "monitor-refresh", max: 12, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/monitor/outreach") limits.push({ scope: "monitor-outreach", max: 30, windowMs: hour });
  if (request.method === "POST" && pathname === "/api/monitor/tiktok") limits.push({ scope: "monitor-tiktok", max: 50, windowMs: hour });
  if (request.method === "POST" && /^\/api\/strategy\/plans\/[^/]+\/videos$/.test(pathname)) limits.push({ scope: "strategy-video", max: 12, windowMs: hour });
  return limits;
}

function clientIdentity(request: Request): string {
  // Cloudflare sets this header at the edge. The cookie fallback keeps local
  // previews usable but cannot stop someone who deliberately rotates cookies.
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) return `ip:${ip}`;
  const session = request.headers.get("cookie")?.match(/(?:^|;\s*)sw_session=([a-f0-9-]{36})(?:;|$)/)?.[1];
  return session ? `session:${session}` : "unknown";
}

async function hash(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function protectWrite(request: Request, db?: D1Database): Promise<Response | null> {
  const limits = writeLimits(request);
  if (!limits.length) return null;
  if (!sameOriginRequest(request)) return new Response(JSON.stringify({ error: "Invalid request origin." }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (!db) return new Response(JSON.stringify({ error: "Service temporarily unavailable." }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } });

  const identity = clientIdentity(request);
  const now = Date.now();
  for (const limit of limits) {
    const key = await hash(`request:${limit.scope}:${identity}`);
    const resetBefore = now - limit.windowMs;
    // This upsert is atomic in D1. The existing auth_attempts table stores only
    // hashed keys, a count, and the start of each rolling window.
    const result = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts, window_started_at AS windowStartedAt")
      .bind(key, now, resetBefore, resetBefore).first<{ attempts: number; windowStartedAt: number }>();
    if (result && result.attempts > limit.max) {
      const retryAfter = Math.max(1, Math.ceil((result.windowStartedAt + limit.windowMs - now) / 1000));
      return new Response(JSON.stringify({ error: "Too many requests. Please try again later." }), {
        status: 429,
        headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(retryAfter) },
      });
    }
  }
  return null;
}

export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("permissions-policy", "geolocation=(), payment=()");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
