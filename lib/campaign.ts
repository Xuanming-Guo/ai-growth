// Pure campaign maths, shared by the API, the pages and the tests.

export type EntryViews = { id: string; views: number | null; createdAt: number };

/**
 * What each creator has earned: views / 1,000 x rate, paid out in join order until the budget runs out.
 * Entries without a view count earn nothing yet.
 */
export function allocateEarnings(entries: EntryViews[], ratePence: number, budgetPence: number): Map<string, number> {
  let left = Math.max(0, budgetPence);
  const result = new Map<string, number>();
  for (const entry of [...entries].sort((a, b) => a.createdAt - b.createdAt)) {
    const earned = entry.views && entry.views > 0 ? Math.floor(entry.views / 1000 * ratePence) : 0;
    const paid = Math.min(earned, left);
    left -= paid;
    result.set(entry.id, paid);
  }
  return result;
}

export const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Instagram post or reel link -> its shortcode, used to match a creator's entry to public reel data. */
export function instagramShortcode(url: string): string | null {
  return /instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/.exec(url)?.[1] || null;
}

/** "ABC-12": short, readable code a customer shows at the till. */
export function makeCode(business: string): string {
  const stem = business.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "LOCAL";
  const digits = crypto.getRandomValues(new Uint8Array(2));
  return `${stem}${(digits[0] % 90) + 10}`;
}
