export function normalizeWaitlistProfile(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const profile = value.trim();
  if (!profile) return null;
  if (profile.length > 300 || /[\x00-\x1f\x7f<>]/.test(profile)) return undefined;

  if (/^@?[a-zA-Z0-9._-]{2,60}$/.test(profile)) {
    return profile.startsWith("@") ? profile : `@${profile}`;
  }

  try {
    const address = /^(?:www\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|facebook\.com|threads\.net|linkedin\.com|twitch\.tv)\//i.test(profile)
      ? `https://${profile}` : profile;
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".") ||
      url.hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) return undefined;
    url.hash = "";
    const normalized = url.toString();
    return normalized.length <= 300 ? normalized : undefined;
  } catch {
    return undefined;
  }
}
