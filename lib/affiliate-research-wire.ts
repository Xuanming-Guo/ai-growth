import { researchJsonObject } from "./research-json.ts";

type Citation = { type?: string; url?: string; title?: string; cited_text?: string };
type Block = { type?: string; text?: string; citations?: Citation[]; content?: Array<{ url?: string; title?: string }> | { type?: string; error_code?: string } };
export type AffiliateResearchMessage = { content?: Block[] };

export type CreatorReach = {
  postsMeasured: number;
  medianViews: number | null;
  bestViews: number | null;
  tier: "unknown" | "early" | "growing" | "established";
};

export function measuredReach(posts: { views: number | null }[]): CreatorReach {
  const views = posts.map((post) => post.views).filter((count): count is number =>
    typeof count === "number" && Number.isFinite(count) && count >= 0).sort((a, b) => a - b);
  const middle = Math.floor(views.length / 2);
  const medianViews = views.length ? Math.round(views.length % 2 ? views[middle] : (views[middle - 1] + views[middle]) / 2) : null;
  return { postsMeasured: views.length, medianViews, bestViews: views.at(-1) ?? null,
    tier: medianViews === null ? "unknown" : medianViews < 5_000 ? "early" : medianViews < 50_000 ? "growing" : "established" };
}

export type AffiliateProgram = {
  brand: string;
  programName: string;
  programUrl: string;
  applicationUrl: string;
  applicationProcess: string;
  sourceUrl: string;
  sourceTitle: string;
  whyRelevant: string;
  eligibilityNote: string;
  reachFit: string;
  applicationDraft: string;
};
type RejectionReason = "invalid_row" | "invalid_url" | "uncited_source" | "brand_host_mismatch" | "no_program_evidence" | "missing_fields" | "duplicate_brand";
export type AffiliateResearchDiagnostics = {
  candidateCount: number;
  inspectedCount: number;
  citationCount: number;
  retainedCount: number;
  outcome: "no_model_programs" | "all_candidates_rejected" | "retained_programs";
  rejected: Partial<Record<RejectionReason, number>>;
};
export type AffiliateResearchResult = { niche: string; programs: AffiliateProgram[]; diagnostics: AffiliateResearchDiagnostics };

const excludedHosts = /(^|\.)(facebook\.com|instagram\.com|tiktok\.com|youtube\.com|reddit\.com|pinterest\.com|awin\.com|impact\.com|partnerize\.com|rakutenadvertising\.com)$/i;
// A creator-access or ambassador page can offer only event perks. This panel
// is for monetisable referrals, so its cited page must advertise that kind of program.
const programmeSignal = /affiliate|referral|commission/i;

function officialUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 800) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !url.hostname.includes(".") || excludedHosts.test(url.hostname)) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname)) return null;
    return url;
  } catch { return null; }
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Only retain programs whose exact brand-hosted application page was returned by web search. */
export function parseAffiliateResearch(message: AffiliateResearchMessage): AffiliateResearchResult | null {
  const citations = new Map<string, { title: string; citedText: string }>();
  function addCitation(value: unknown, title: unknown, citedText?: unknown) {
    const url = officialUrl(value);
    if (!url) return;
    const previous = citations.get(url.href);
    citations.set(url.href, {
      title: clean(title, 120) || previous?.title || url.hostname,
      // Only provider-attributed source excerpts count here, never the model's
      // programName or draft. Ambassador pages can offer commission without
      // including "affiliate" in their page title or URL.
      citedText: `${previous?.citedText || ""} ${clean(citedText, 2000)}`.trim().slice(0, 4000),
    });
  }
  for (const block of message.content || []) {
    for (const citation of block.citations || []) {
      if (citation.type !== "web_search_result_location") continue;
      addCitation(citation.url, citation.title, citation.cited_text);
    }
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) for (const item of block.content) {
      addCitation(item.url, item.title);
    }
  }
  const texts = (message.content || []).filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!);
  const parsed = researchJsonObject(texts, (value): value is Record<string, unknown> & { programs: unknown[] } => Boolean(value
    && typeof value === "object" && !Array.isArray(value) && "programs" in value && Array.isArray(value.programs)));
  if (!parsed) return null;
  const niche = clean((parsed as { niche?: unknown }).niche, 120);
  const programs: AffiliateProgram[] = [];
  const seen = new Set<string>();
  const diagnostics: AffiliateResearchDiagnostics = { candidateCount: parsed.programs.length, inspectedCount: 0,
    citationCount: citations.size, retainedCount: 0, outcome: "no_model_programs", rejected: {} };
  function reject(reason: RejectionReason) {
    diagnostics.rejected[reason] = (diagnostics.rejected[reason] || 0) + 1;
  }
  for (const item of (parsed as { programs: unknown[] }).programs.slice(0, 8)) {
    diagnostics.inspectedCount++;
    if (!item || typeof item !== "object" || Array.isArray(item)) { reject("invalid_row"); continue; }
    const row = item as Record<string, unknown>;
    const source = officialUrl(row.sourceUrl);
    const site = officialUrl(row.programUrl);
    const brand = clean(row.brand, 90);
    const programName = clean(row.programName, 110);
    const process = clean(row.applicationProcess, 450);
    const whyRelevant = clean(row.whyRelevant, 230);
    const eligibilityNote = clean(row.eligibilityNote, 280);
    const reachFit = clean(row.reachFit, 230);
    const draft = typeof row.applicationDraft === "string" ? row.applicationDraft.trim().slice(0, 1800) : "";
    if (!source || !site) { reject("invalid_url"); continue; }
    const citation = citations.get(source.href);
    if (!citation) { reject("uncited_source"); continue; }
    if (site.hostname.replace(/^www\./, "") !== source.hostname.replace(/^www\./, "")) { reject("brand_host_mismatch"); continue; }
    // An official domain's generic home page is not evidence that an application programme exists.
    if (!programmeSignal.test(`${source.pathname} ${citation.title} ${citation.citedText}`)) { reject("no_program_evidence"); continue; }
    if (!brand || !programName || !process || !whyRelevant || !eligibilityNote || !reachFit || !draft) { reject("missing_fields"); continue; }
    if (seen.has(source.hostname)) { reject("duplicate_brand"); continue; }
    // Link to the cited official application/program page. Never trust a model-supplied
    // outbound application URL, which could be an invented form or affiliate link.
    seen.add(source.hostname);
    programs.push({ brand, programName, programUrl: source.href, applicationUrl: source.href,
      applicationProcess: process, sourceUrl: source.href, sourceTitle: citation.title, whyRelevant, eligibilityNote, reachFit,
      applicationDraft: draft });
    if (programs.length === 3) break;
  }
  diagnostics.retainedCount = programs.length;
  diagnostics.outcome = programs.length ? "retained_programs" : diagnostics.candidateCount ? "all_candidates_rejected" : "no_model_programs";
  return { niche, programs, diagnostics };
}
