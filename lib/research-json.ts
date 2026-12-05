/** Extract a complete JSON object without repairing truncated model output. */
export function researchJsonObject<T>(texts: string[], accepts: (value: unknown) => value is T): T | null {
  const bounded = texts.filter((text) => typeof text === "string").map((text) => text.slice(0, 60_000));
  for (const text of [...bounded].reverse().concat(bounded.join("").slice(-100_000))) {
    const candidates: string[] = [];
    let depth = 0, start = -1, quoted = false, escaped = false;
    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (depth === 0) {
        if (character === "{") { start = index; depth = 1; quoted = false; escaped = false; }
        continue;
      }
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') quoted = false;
      } else if (character === '"') quoted = true;
      else if (character === "{") depth++;
      else if (character === "}" && --depth === 0) candidates.push(text.slice(start, index + 1));
    }
    for (const candidate of candidates.reverse()) {
      try { const value: unknown = JSON.parse(candidate); if (accepts(value)) return value; }
      catch { /* JSON remains strict: incomplete, invalid or fabricated repairs are rejected. */ }
    }
  }
  return null;
}

type ResearchBlock = { type?: string; text?: string; content?: unknown };
/** Logs only provider response shape and error codes, never account content. */
export function researchResponseShape(blocks: ResearchBlock[], stopReason?: string): object {
  return {
    stopReason: stopReason || "unknown",
    blockTypes: blocks.map((block) => block.type || "unknown"),
    textLengths: blocks.filter((block) => block.type === "text").map((block) => block.text?.length || 0),
    searchErrors: blocks.flatMap((block) => {
      if (block.type !== "web_search_tool_result" || !block.content || typeof block.content !== "object" || Array.isArray(block.content)) return [];
      const error = block.content as { error_code?: unknown };
      return typeof error.error_code === "string" ? [error.error_code.slice(0, 80)] : [];
    }),
  };
}
