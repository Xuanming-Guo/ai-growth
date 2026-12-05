import { tiktokAccount } from "@/lib/monitor";
import { cachedLocalBusinesses, discoverLocalBusinesses } from "@/lib/monitor-business";
import { apiJson, database, sameOrigin, session } from "@/lib/server";

type Job = { status: string; scriptJson: string | null };

/** Suggest cited, relevant businesses after a visitor's video is ready. Never send outreach. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 500) return apiJson({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = body && typeof body === "object" && !Array.isArray(body) && "handle" in body && typeof body.handle === "string"
    ? tiktokAccount(body.handle) : null;
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);

  const visitor = session(request), area = "Manchester";
  try {
    const db = database();
    const job = await db.prepare("SELECT status, script_json AS scriptJson FROM prepared_videos WHERE session_id = ? AND handle = ? ORDER BY created_at DESC LIMIT 1")
      .bind(visitor.id, handle).first<Job>();
    if (job?.status !== "ready" || !job.scriptJson) return apiJson({ error: "Prepare the video first." }, 409, visitor.cookie);
    const parsed = JSON.parse(job.scriptJson) as { topic?: unknown };
    const niche = typeof parsed.topic === "string" ? parsed.topic.trim().slice(0, 60) : "";
    if (niche.length < 3) return apiJson({ error: "The video did not establish a clear topic." }, 422, visitor.cookie);

    let research = await cachedLocalBusinesses(niche, area);
    if (!research) {
      const key = `prepared_video_leads:${visitor.id}:${new Date().toISOString().slice(0, 10)}`;
      const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
        .bind(key, Date.now()).first<{ attempts: number }>();
      if ((usage?.attempts || 0) > 2) return apiJson({ status: "quota_limited", area, leads: [] }, 200, visitor.cookie);
      research = await discoverLocalBusinesses(niche, area);
    }
    const leads = research.leads.map((lead) => ({ ...lead,
      emailDraft: `Subject: Paid creator collaboration idea for ${lead.name}\n\nHi ${lead.name} team,\n\nI make ${niche} videos and saw that your business could be a good fit. Would you be open to discussing one paid creator post?\n\nI can share examples, agree the brief and fee in advance, and report the post's results afterward.\n\nThanks,\n[Your name]`,
    }));
    return apiJson({ status: research.status, area, niche, leads,
      note: "Potential partners from cited public sources, including community-supplied OpenStreetMap listings. Website ownership, sponsorship interest, and payment have not been verified. You review and send any message yourself." }, 200, visitor.cookie);
  } catch (cause) {
    console.warn("Prepared-video business leads unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ status: "unavailable", area, leads: [] }, 200, visitor.cookie);
  }
}
