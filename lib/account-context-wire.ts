import { researchJsonObject } from "./research-json.ts";

type Citation = { type?: string; url?: string; title?: string };
type Block = { type?: string; text?: string; citations?: Citation[]; content?: Array<{ url?: string; title?: string }> | { type?: string; error_code?: string } };
export type AccountResearchMessage = { content?: Block[] };

export type AccountContextResult = {
  accountType: "business" | "creator" | "unknown";
  accountNiche: string;
  captionInference: string;
  externalFacts: Array<{ text: string; sourceUrl: string; sourceTitle: string }>;
  location: { name: string; basis: "official_source" | "cited_activity_area" | "repeated_post_captions"; sourceUrls: string[] } | null;
};

function publicSource(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 800) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

/** External facts survive only when their exact URL was returned by web search. */
export function parseAccountContextResearch(message: AccountResearchMessage, postCaptions: ReadonlyMap<string, string> = new Map()): AccountContextResult | null {
  const sources = new Map<string, string>();
  for (const block of message.content || []) {
    for (const citation of block.citations || []) {
      if (citation.type !== "web_search_result_location") continue;
      const url = publicSource(citation.url);
      if (url) sources.set(url, (citation.title || new URL(url).hostname).slice(0, 120));
    }
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) for (const result of block.content) {
      const url = publicSource(result.url);
      if (url) sources.set(url, (result.title || new URL(url).hostname).slice(0, 120));
    }
  }
  const texts = (message.content || []).filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!);
  const raw = researchJsonObject(texts, (value): value is Record<string, unknown> => Boolean(value && typeof value === "object"
    && !Array.isArray(value) && "accountType" in value && ("accountNiche" in value || "captionInference" in value)));
  if (!raw) return null;
  const data = raw as { accountType?: unknown; accountNiche?: unknown; captionInference?: unknown; externalFacts?: unknown; location?: unknown };
  const accountType = ["business", "creator", "unknown"].includes(String(data.accountType))
    ? data.accountType as AccountContextResult["accountType"] : "unknown";
  const accountNiche = typeof data.accountNiche === "string" ? data.accountNiche.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const captionInference = typeof data.captionInference === "string" ? data.captionInference.replace(/\s+/g, " ").trim().slice(0, 400) : "";
  const externalFacts: AccountContextResult["externalFacts"] = [];
  if (Array.isArray(data.externalFacts)) for (const item of data.externalFacts.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const fact = item as { text?: unknown; sourceUrl?: unknown };
    const sourceUrl = publicSource(fact.sourceUrl);
    const text = typeof fact.text === "string" ? fact.text.replace(/\s+/g, " ").trim().slice(0, 240) : "";
    if (!sourceUrl || !sources.has(sourceUrl) || text.length < 8 || externalFacts.some((entry) => entry.sourceUrl === sourceUrl)) continue;
    externalFacts.push({ text, sourceUrl, sourceTitle: sources.get(sourceUrl)! });
    if (externalFacts.length === 5) break;
  }
  let location: AccountContextResult["location"] = null;
  if (data.location && typeof data.location === "object" && !Array.isArray(data.location)) {
    const candidate = data.location as { name?: unknown; basis?: unknown; sourceUrls?: unknown };
    const name = typeof candidate.name === "string" ? candidate.name.trim().replace(/\s+/g, " ") : "";
    const urls = Array.isArray(candidate.sourceUrls) ? candidate.sourceUrls.filter((url): url is string => typeof url === "string") : [];
    // A place must be explicitly supported by a source tied to this exact
    // account, or by two different scanned captions that actually name it.
    if (name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'-]+$/u.test(name)) {
      if (candidate.basis === "official_source") {
        const place = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const cited = urls.map((url) => publicSource(url)).find((url) => url && externalFacts.some((fact) => fact.sourceUrl === url
          && (new RegExp(`(?:based|located|headquartered|headquarters|offices?|address|operates?)\\b.{0,80}\\b${place}(?=$|[^\\p{L}])`, "iu").test(fact.text)
            || new RegExp(`\\b${place}[- ]based\\b`, "iu").test(fact.text))
          && !/\b(?:visited|travelled|traveled|attended|trip to)\b/i.test(fact.text)));
        if (cited) location = { name, basis: "official_source", sourceUrls: [cited] };
      } else if (candidate.basis === "cited_activity_area") {
        // A linked organisation may name the area it regularly serves without
        // publishing a registered address. Treat that as a tentative search
        // area, never a verified home base or creator residence.
        const cited = urls.map((url) => publicSource(url)).find((url) => url && externalFacts.some((fact) => {
          if (fact.sourceUrl !== url) return false;
          const lower = fact.text.toLocaleLowerCase();
          const place = name.toLocaleLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`(?:serves?|operates?|works?|supports?|engages?|based|active|community|students?|businesses?)\\b.{0,100}\\b(?:in|around|across|of)\\s+${place}\\b`, "iu").test(lower)
            && !/\b(?:visited|travelled|traveled|attended|trip to)\b/i.test(lower);
        }));
        if (cited) location = { name, basis: "cited_activity_area", sourceUrls: [cited] };
      } else if (candidate.basis === "repeated_post_captions") {
        const supporting = [...new Set(urls)].filter((url) => {
          const caption = postCaptions.get(url);
          if (!caption) return false;
          const place = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`(?:based|living|live|located|from)\\s+(?:here\\s+)?(?:in\\s+)?${place}(?=$|[^\\p{L}])`, "iu").test(caption);
        });
        if (supporting.length >= 2) location = { name, basis: "repeated_post_captions", sourceUrls: supporting.slice(0, 3) };
      }
    }
  }
  return { accountType, accountNiche, captionInference, externalFacts, location };
}
