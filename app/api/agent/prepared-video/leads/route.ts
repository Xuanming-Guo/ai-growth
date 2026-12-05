import { tiktokAccount } from "@/lib/monitor";
import { rankAndPitch } from "@/lib/business-brain";
import { cachedLocalBusinesses, discoverLocalBusinesses } from "@/lib/monitor-business";
import { apiJson, database, sameOrigin, session } from "@/lib/server";

type Job = { scriptJson: string };
type AccountPost = { videoId: string; caption: string; views: number | null; postedAt: number | null; analysisJson: string | null };

const themes = [
  { label: "Fitness", pattern: /gym|fitness|workout|training|exercise|lifting|bodybuild|pilates|yoga/i },
  { label: "Style", pattern: /outfit|fashion|menswear|style|clothing|wardrobe|sneaker|shoe|trouser|streetwear/i },
  { label: "Food", pattern: /food|cook|recipe|restaurant|cafe|coffee|meal|baking/i },
  { label: "Beauty", pattern: /beauty|makeup|skin|hair|cosmetic/i },
] as const;

function accountEvidence(history: AccountPost[], recent: AccountPost[], best: AccountPost[]) {
  const posts = [...new Map([...recent, ...best].map((post) => [post.videoId, post])).values()];
  const inspected = posts.map((post) => {
    let visual = "";
    try {
      const analysis = post.analysisJson ? JSON.parse(post.analysisJson) as { opening?: unknown; format?: unknown } : null;
      visual = [analysis?.opening, analysis?.format].filter((part): part is string => typeof part === "string").join(" ").slice(0, 180);
    } catch { /* Ignore malformed historical analysis. */ }
    return { videoId: post.videoId, caption: post.caption.slice(0, 150), visual, views: post.views };
  });
  const signals = themes.map((theme) => ({ label: theme.label,
    posts: history.filter((post) => theme.pattern.test(`${post.caption} ${post.analysisJson || ""}`)).length,
    recentPosts: inspected.filter((post) => recent.some((row) => row.videoId === post.videoId) && theme.pattern.test(`${post.caption} ${post.visual}`)).length,
    topViewedPosts: inspected.filter((post) => best.some((row) => row.videoId === post.videoId) && theme.pattern.test(`${post.caption} ${post.visual}`)).length,
  })).filter((theme) => theme.posts > 0)
    // Repeated hashtags alone can swamp a smaller topic that appears in the
    // account's best-performing posts. Give recent and top-viewed evidence
    // more weight when choosing the outreach niche.
    .sort((a, b) => (Math.min(b.posts, 20) + b.recentPosts * 4 + b.topViewedPosts * 8)
      - (Math.min(a.posts, 20) + a.recentPosts * 4 + a.topViewedPosts * 8));
  const researchSample = [...new Map([...best.slice(0, 6), ...recent.slice(0, 6)]
    .map((post) => [post.videoId, inspected.find((item) => item.videoId === post.videoId)!])).values()];
  return {
    context: researchSample.map((post, index) => `${index + 1}. ${recent.some((row) => row.videoId === post.videoId) ? "recent" : ""}${best.some((row) => row.videoId === post.videoId) ? " top-viewed" : ""}; ${post.views ?? "?"} views; caption: ${post.caption.slice(0, 100)}; sampled visuals: ${post.visual.slice(0, 90) || "none"}`).join("\n").slice(0, 3000),
    signals: { postsMeasured: history.length, postsSampled: inspected.length, recentSample: recent.length, topViewedSample: best.length, visualInspections: history.filter((post) => Boolean(post.analysisJson)).length, themes: signals },
  };
}

/** Suggest cited, relevant businesses after a public scan, even if video rendering fails. Never send outreach. */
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
    const job = await db.prepare("SELECT script_json AS scriptJson FROM prepared_videos WHERE session_id = ? AND handle = ? AND status IN ('queued', 'rendering', 'ready') AND script_json IS NOT NULL ORDER BY created_at DESC LIMIT 1")
      .bind(visitor.id, handle).first<Job>();
    const scan = await db.prepare("SELECT status, post_count AS postCount, requested_at AS requestedAt FROM public_tiktok_scans WHERE handle = ?")
      .bind(handle).first<{ status: string; postCount: number; requestedAt: number }>();
    if (!scan || scan.status !== "ready" || scan.postCount < 1) return apiJson({ error: "Finish scanning the account first." }, 409, visitor.cookie);
    const parsed = job?.scriptJson ? JSON.parse(job.scriptJson) as { topic?: unknown; hook?: unknown } : null;

    // The video script can reflect one unusually successful post. Use recent
    // behaviour and top-viewed posts so the lead search sees the account mix.
    const rows = await db.prepare("SELECT video_id AS videoId, caption, views, posted_at AS postedAt, analysis_json AS analysisJson FROM public_tiktok_posts WHERE handle = ? AND observed_at = ? ORDER BY posted_at DESC LIMIT 500")
      .bind(handle, scan.requestedAt).all<AccountPost>();
    const history = rows.results || [];
    if (!history.length) return apiJson({ error: "The scan has no accessible posts yet." }, 409, visitor.cookie);
    const recent = history.slice(0, 12);
    const best = [...history].filter((post) => post.views !== null).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 12);
    const account = accountEvidence(history, recent, best);
    const niche = [account.signals.themes.slice(0, 2).map((theme) => theme.label).join(" and "), typeof parsed?.topic === "string" ? parsed.topic.trim().slice(0, 60) : ""]
      .filter(Boolean).join("; ").slice(0, 120);
    if (niche.length < 3) return apiJson({ error: "The accessible posts do not establish a clear niche yet." }, 422, visitor.cookie);

    let research = await cachedLocalBusinesses(niche, area, account.context);
    if (!research) {
      const key = `prepared_video_leads:v2:${visitor.id}:${new Date().toISOString().slice(0, 10)}`;
      const usage = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
        .bind(key, Date.now()).first<{ attempts: number }>();
      if ((usage?.attempts || 0) > 5) return apiJson({ status: "quota_limited", area, niche, accountSignals: account.signals, leads: [] }, 200, visitor.cookie);
      research = await discoverLocalBusinesses(niche, area, account.context);
    }
    const measured = history.map((post) => post.views).filter((view): view is number => typeof view === "number" && Number.isFinite(view)).sort((a, b) => a - b);
    const middle = Math.floor(measured.length / 2);
    const median = measured.length ? (measured.length % 2 ? measured[middle] : Math.round((measured[middle - 1] + measured[middle]) / 2)) : null;
    const bestPost = best[0];
    const proof = median !== null && bestPost?.views !== null
      ? `A public snapshot of ${measured.length} accessible posts shows a median of ${median.toLocaleString("en-GB")} views and a best post of ${bestPost.views.toLocaleString("en-GB")} views. Counts can change.` : "I can share my recent post results.";
    const hook = typeof parsed?.hook === "string" ? parsed.hook.replace(/[\r\n]+/g, " ").trim().slice(0, 160) : "";
    // Opus reads each business's own site and the creator's posts, ranks the fit and writes the pitch.
    // ponytail: falls back to the plain template if Opus is unavailable or finds nothing worth pitching.
    const brain = research.leads.length ? await rankAndPitch({ handle, niche, accountContext: account.context, proofLine: proof }, research.leads).catch((cause) => {
      console.warn("Business brain unavailable:", cause instanceof Error ? cause.message : "unknown error");
      return null;
    }) : null;
    if (brain?.length) return apiJson({ status: research.status, area, niche, accountSignals: account.signals, matchedBy: "opus",
      leads: brain.map((lead) => ({ ...lead, emailDraft: `Subject: ${lead.subject}

${lead.emailBody}` })),
      note: "Ranked by Claude Opus from each business's own website and this account's public posts. Contact emails are copied from the business's site and not confirmed by them. No business has agreed to sponsor anyone. You review and send any message yourself." }, 200, visitor.cookie);
    const leads = research.leads.map((lead) => ({ ...lead,
      emailDraft: `Subject: One paid TikTok idea for ${lead.name}\n\nHi ${lead.name} team,\n\nI create TikTok content as @${handle}. ${proof} I found ${lead.name} while looking for Manchester businesses relevant to ${niche}.${hook ? `\n\nA content angle I could adapt for your business: ${hook}` : ""}\n\nWould you be open to discussing one paid TikTok post? We can agree the brief, fee, usage rights and how results will be reported before anything goes live.${bestPost ? `\n\nA public example: https://www.tiktok.com/@${handle}/video/${bestPost.videoId}` : ""}\n\nThanks,\n[Your name]`,
    }));
    return apiJson({ status: research.status, area, niche, accountSignals: account.signals, leads,
      note: "Potential partners from cited public sources, including community-supplied OpenStreetMap listings. Listed contact emails may be stale and are not verified by the business. Sponsorship interest and payment are not confirmed. You review and send any message yourself." }, 200, visitor.cookie);
  } catch (cause) {
    console.warn("Prepared-video business leads unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ status: "unavailable", area, leads: [] }, 200, visitor.cookie);
  }
}
