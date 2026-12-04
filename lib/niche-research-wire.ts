type Citation = { type?: string; url?: string; title?: string };
type TextBlock = { type?: string; text?: string; citations?: Citation[] };
export type ResearchMessage = { content?: TextBlock[] };

/** Keep the complete answer: citations may be attached to only part of a sentence. */
export function parseCitedResearch(message: ResearchMessage): { note: string; sources: Array<{ url: string; title: string }> } | null {
  const blocks = (message.content || []).filter((block) => block.type === "text" && block.text);
  const note = blocks.map((block) => block.text).join("").replace(/\s+/g, " ").trim();
  const sources = new Map<string, { url: string; title: string }>();
  for (const block of blocks) {
    for (const citation of block.citations || []) {
      if (citation.type !== "web_search_result_location" || !citation.url) continue;
      try {
        const url = new URL(citation.url);
        if (url.protocol !== "https:" || url.username || url.password) continue;
        if (!sources.has(url.href)) sources.set(url.href, { url: url.href, title: (citation.title || url.hostname).slice(0, 120) });
      } catch { /* Ignore malformed citations. */ }
    }
  }
  if (!note || sources.size === 0) return null;
  // Avoid cutting a sentence in half if the provider unexpectedly exceeds the limit.
  const capped = note.length > 900 ? note.slice(0, 900).replace(/\s+\S*$/, "").trim() : note;
  return { note: capped, sources: [...sources.values()].slice(0, 4) };
}
