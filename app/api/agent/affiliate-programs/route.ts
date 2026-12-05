import { researchAffiliatePrograms } from "@/lib/affiliate-research";
import { tiktokAccount } from "@/lib/monitor";
import { outreachAccess, protectOutreachDraft } from "@/lib/outreach-access";
import { apiJson, database, sameOrigin, session } from "@/lib/server";

/** Research official programs from the accessible account sample; never submit an application. */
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
  const visitor = session(request);
  try {
    const db = database();
    const [research, access] = await Promise.all([researchAffiliatePrograms(handle, visitor.id), outreachAccess(request, db)]);
    const programs = research.programs.map(({ applicationDraft, ...program }) => {
      const protectedDraft = protectOutreachDraft(applicationDraft, access.fullDraftAccess);
      return { ...program, applicationDraftPreview: protectedDraft.draftPreview,
        applicationDraftLocked: protectedDraft.draftLocked,
        ...(protectedDraft.draft ? { applicationDraft: protectedDraft.draft } : {}) };
    });
    return apiJson({ ...research, programs, billingConfigured: access.configured }, 200, visitor.cookie);
  } catch (cause) {
    console.warn("Affiliate programs unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ status: "unavailable", handle, niche: "", postsSampled: 0, programs: [], note: "Affiliate research is temporarily unavailable." }, 200, visitor.cookie);
  }
}
