import { tiktokAccount } from "@/lib/monitor";
import { cachedLocalBusinesses, discoverLocalBusinesses } from "@/lib/monitor-business";
import { apiJson, database, sameOrigin, session } from "@/lib/server";

type Job = { scriptJson: string; analysisJson: string | null };

/** Suggest cited, relevant businesses as soon as the post plan exists. Never send outreach. */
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
    const job = await db.prepare("SELECT script_json AS scriptJson, analysis_json AS analysisJson FROM prepared_videos WHERE session_id = ? AND handle = ? AND status IN ('queued', 'rendering', 'ready') AND script_json IS NOT NULL ORDER BY created_at DESC LIMIT 1")
      .bind(visitor.id, handle).first<Job>();
    if (!job) return apiJson({ error: "Finish scanning the account first." }, 409, visitor.cookie);
    const parsed = JSON.parse(job.scriptJson) as { topic?: unknown; hook?: unknown };
    const evidence = job.analysisJson ? JSON.parse(job.analysisJson) as { postCount?: number; usualViews?: number; bestViews?: number; bestUrl?: string } : null;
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
    const proof = evidence?.postCount && typeof evidence.usualViews === "number" && Number.isFinite(evidence.usualViews) && typeof evidence.bestViews === "number" && Number.isFinite(evidence.bestViews)
      ? `A public snapshot of ${evidence.postCount} accessible posts shows a median of ${Math.round(evidence.usualViews).toLocaleString("en-GB")} views and a best post of ${Math.round(evidence.bestViews).toLocaleString("en-GB")} views. Counts can change.` : "I can share my recent post results.";
    const hook = typeof parsed.hook === "string" ? parsed.hook.replace(/[\r\n]+/g, " ").trim().slice(0, 160) : "";
    const leads = research.leads.map((lead) => ({ ...lead,
      emailDraft: `Subject: One paid TikTok idea for ${lead.name}\n\nHi ${lead.name} team,\n\nI create TikTok content as @${handle}. ${proof} I found ${lead.name} while looking for Manchester businesses relevant to ${niche}.${hook ? `\n\nA content angle I could adapt for your business: ${hook}` : ""}\n\nWould you be open to discussing one paid TikTok post? We can agree the brief, fee, usage rights and how results will be reported before anything goes live.${evidence?.bestUrl ? `\n\nA public example: ${evidence.bestUrl}` : ""}\n\nThanks,\n[Your name]`,
    }));
    return apiJson({ status: research.status, area, niche, leads,
      note: "Potential partners from cited public sources, including community-supplied OpenStreetMap listings. Listed contact emails may be stale and are not verified by the business. Sponsorship interest and payment are not confirmed. You review and send any message yourself." }, 200, visitor.cookie);
  } catch (cause) {
    console.warn("Prepared-video business leads unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ status: "unavailable", area, leads: [] }, 200, visitor.cookie);
  }
}
