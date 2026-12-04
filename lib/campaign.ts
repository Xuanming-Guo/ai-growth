// Pure campaign maths, shared by the API, the pages and the tests.

export type EntryViews = { id: string; views: number | null; viewsSource: string; createdAt: number };

/**
 * Estimate what the business may owe from independently checked public views.
 * These figures are not payments or reserved funds. Unchecked and creator-entered
 * counts do not consume the business's self-declared budget.
 */
export function allocateEstimatedOwed(entries: EntryViews[], ratePence: number, budgetPence: number): Map<string, number> {
  let left = Math.max(0, budgetPence);
  const result = new Map<string, number>();
  for (const entry of [...entries].sort((a, b) => a.createdAt - b.createdAt)) {
    const calculated = entry.viewsSource === "instagram_public" && entry.views && entry.views > 0
      ? Math.floor(entry.views / 1000 * ratePence) : 0;
    const estimatedOwed = Math.min(calculated, left);
    left -= estimatedOwed;
    result.set(entry.id, estimatedOwed);
  }
  return result;
}

export const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Instagram post or reel link -> its shortcode, used to match a creator's entry to public reel data. */
export function instagramShortcode(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !["instagram.com", "www.instagram.com"].includes(parsed.hostname.toLowerCase()) || parsed.port || parsed.username || parsed.password) return null;
    return /^\/(?:[A-Za-z0-9._]{1,30}\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})\/?$/.exec(parsed.pathname)?.[1] || null;
  } catch {
    return null;
  }
}

/** "ABC-12": short, readable code a customer shows at the till. */
export function makeCode(business: string): string {
  const stem = business.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "LOCAL";
  const digits = crypto.getRandomValues(new Uint8Array(2));
  return `${stem}${(digits[0] % 90) + 10}`;
}
