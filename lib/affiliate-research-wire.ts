type Citation = { type?: string; url?: string; title?: string };
type Block = { type?: string; text?: string; citations?: Citation[]; content?: Array<{ url?: string; title?: string }> };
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
export type AffiliateResearchResult = { niche: string; programs: AffiliateProgram[] };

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
  const citations = new Map<string, string>();
  for (const block of message.content || []) {
    for (const citation of block.citations || []) {
      if (citation.type !== "web_search_result_location") continue;
      const url = officialUrl(citation.url);
      if (url) citations.set(url.href, clean(citation.title, 120) || url.hostname);
    }
    if (block.type === "web_search_tool_result") for (const item of block.content || []) {
      const url = officialUrl(item.url);
      if (url) citations.set(url.href, clean(item.title, 120) || url.hostname);
    }
  }
  const texts = (message.content || []).filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!);
  let parsed: unknown;
  for (const answer of [...texts].reverse().concat(texts.join(""))) {
    try { parsed = JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); break; }
    catch { /* A paused search may include narration before its final JSON answer. */ }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray((parsed as { programs?: unknown }).programs)) return null;
  const niche = clean((parsed as { niche?: unknown }).niche, 120);
  const programs: AffiliateProgram[] = [];
  const seen = new Set<string>();
  for (const item of (parsed as { programs: unknown[] }).programs.slice(0, 8)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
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
    if (!source || !site || !citations.has(source.href) || site.hostname.replace(/^www\./, "") !== source.hostname.replace(/^www\./, "")) continue;
    // An official domain's generic home page is not evidence that an application programme exists.
    if (!programmeSignal.test(`${source.pathname} ${citations.get(source.href)}`)) continue;
    if (!brand || !programName || !process || !whyRelevant || !eligibilityNote || !reachFit || !draft || seen.has(source.hostname)) continue;
    // Link to the cited official application/program page. Never trust a model-supplied
    // outbound application URL, which could be an invented form or affiliate link.
    seen.add(source.hostname);
    programs.push({ brand, programName, programUrl: source.href, applicationUrl: source.href,
      applicationProcess: process, sourceUrl: source.href, sourceTitle: citations.get(source.href)!, whyRelevant, eligibilityNote, reachFit,
      applicationDraft: draft });
    if (programs.length === 3) break;
  }
  return { niche, programs };
}
