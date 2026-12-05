type Citation = { type?: string; url?: string; title?: string };
type Block = { type?: string; text?: string; citations?: Citation[]; content?: Array<{ url?: string; title?: string }> };
export type AccountResearchMessage = { content?: Block[] };

export type AccountContextResult = {
  accountType: "business" | "creator" | "unknown";
  captionInference: string;
  externalFacts: Array<{ text: string; sourceUrl: string; sourceTitle: string }>;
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
export function parseAccountContextResearch(message: AccountResearchMessage): AccountContextResult | null {
  const sources = new Map<string, string>();
  for (const block of message.content || []) {
    for (const citation of block.citations || []) {
      if (citation.type !== "web_search_result_location") continue;
      const url = publicSource(citation.url);
      if (url) sources.set(url, (citation.title || new URL(url).hostname).slice(0, 120));
    }
    if (block.type === "web_search_tool_result") for (const result of block.content || []) {
      const url = publicSource(result.url);
      if (url) sources.set(url, (result.title || new URL(url).hostname).slice(0, 120));
    }
  }
  const answer = (message.content || []).filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text).join("").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let raw: unknown;
  try { raw = JSON.parse(answer); } catch { return null; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as { accountType?: unknown; captionInference?: unknown; externalFacts?: unknown };
  const accountType = ["business", "creator", "unknown"].includes(String(data.accountType))
    ? data.accountType as AccountContextResult["accountType"] : "unknown";
  const captionInference = typeof data.captionInference === "string" ? data.captionInference.replace(/\s+/g, " ").trim().slice(0, 250) : "";
  const externalFacts: AccountContextResult["externalFacts"] = [];
  if (Array.isArray(data.externalFacts)) for (const item of data.externalFacts.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const fact = item as { text?: unknown; sourceUrl?: unknown };
    const sourceUrl = publicSource(fact.sourceUrl);
    const text = typeof fact.text === "string" ? fact.text.replace(/\s+/g, " ").trim().slice(0, 240) : "";
    if (!sourceUrl || !sources.has(sourceUrl) || text.length < 8 || externalFacts.some((entry) => entry.sourceUrl === sourceUrl)) continue;
    externalFacts.push({ text, sourceUrl, sourceTitle: sources.get(sourceUrl)! });
    if (externalFacts.length === 3) break;
  }
  return { accountType, captionInference, externalFacts };
}
