/** Extract a Reel shortcode only from a real Instagram HTTPS permalink. */
export function shortcodeFromReelUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["instagram.com", "www.instagram.com"].includes(url.hostname)) return null;
    return url.pathname.match(/^\/reel\/([A-Za-z0-9_-]+)\/?$/)?.[1] || null;
  } catch { return null; }
}

/** Meta returns missing insights as an empty array; that must not become zero. */
export function parseInsight(data: unknown, name: string): number | null {
  if (!data || typeof data !== "object" || !("data" in data) || !Array.isArray(data.data)) return null;
  const item = data.data.find((entry) => entry && typeof entry === "object" && entry.name === name);
  if (!item) return null;
  const value = item.total_value?.value ?? item.values?.[0]?.value;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
