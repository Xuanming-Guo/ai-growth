export type NicheTrend = {
  name: string;       // what people call it
  format: string;     // what happens on screen
  line: string;       // the caption or on-screen line people use, verbatim where possible
  sound: string;      // the sound people use, or "" if none
  seen: string;       // when it was seen trending, as the source says
  sourceUrl: string;  // a cited page
  brandSafe: boolean; // safe next to a paying business
};

type Citation = { type?: string; url?: string };
type Block = { type?: string; text?: string; citations?: Citation[] };

const text = (value: unknown, limit: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "");

/** Trends from the model's JSON answer, kept only when their source is a page the web search actually cited. */
export function parseTrends(content: Block[] | undefined): NicheTrend[] {
  const blocks = (content || []).filter((block) => block.type === "text" && block.text);
  const cited = new Set<string>();
  for (const block of blocks) for (const citation of block.citations || []) {
    if (citation.type === "web_search_result_location" && citation.url) cited.add(citation.url);
  }
  const answer = blocks.map((block) => block.text).join("");
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  let parsed: { trends?: unknown };
  try { parsed = JSON.parse(json) as { trends?: unknown }; } catch { return []; }
  if (!Array.isArray(parsed.trends)) return [];
  return parsed.trends.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const sourceUrl = text(item.sourceUrl, 400);
    let url: URL;
    try { url = new URL(sourceUrl); } catch { return []; }
    if (url.protocol !== "https:" || !cited.has(sourceUrl)) return [];
    const trend = { name: text(item.name, 80), format: text(item.format, 240), line: text(item.line, 120), sound: text(item.sound, 100),
      seen: text(item.seen, 60), sourceUrl, brandSafe: item.brandSafe === true };
    return trend.name && trend.format ? [trend] : [];
  }).slice(0, 6);
}
