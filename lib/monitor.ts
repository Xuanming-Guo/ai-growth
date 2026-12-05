import { z } from "zod";
import { cleanHandle } from "./reel-trends.ts";
import { normalizeNiche } from "./trend-score.ts";

export type MonitorSettings = {
  enabled: boolean; niche: string; area: string; platform: "instagram" | "youtube";
  instagramHandles: string[]; youtubeChannels: string[]; tiktokHandles: string[]; lastCheckedAt: number | null; tiktokLastCheckedAt: number | null;
};

const watchList = z.array(z.string().trim().max(120)).max(5);
function instagramAccount(value: string): string | null {
  const raw = value.trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || !/^(www\.)?instagram\.com$/i.test(url.hostname)) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      return parts.length === 1 ? cleanHandle(parts[0]) : null;
    } catch { return null; }
  }
  return /^@?[a-zA-Z0-9._]{1,30}$/.test(raw) ? cleanHandle(raw) : null;
}
export const monitorInputSchema = z.object({
  enabled: z.boolean(), niche: z.string().trim().min(2).max(80), area: z.string().trim().min(2).max(80),
  platform: z.enum(["instagram", "youtube"]),
  instagramHandles: watchList.default([]), youtubeChannels: watchList.default([]), tiktokHandles: watchList.default([]),
}).strict();

export function tiktokAccount(value: string): string | null {
  const raw = value.trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || !/^(www\.)?tiktok\.com$/i.test(url.hostname)) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      return parts.length === 1 && /^@[a-zA-Z0-9._]{2,24}$/.test(parts[0]) ? parts[0].slice(1).toLowerCase() : null;
    } catch { return null; }
  }
  return /^@?[a-zA-Z0-9._]{2,24}$/.test(raw) ? raw.replace(/^@/, "").toLowerCase() : null;
}

export function youtubeChannel(value: string): string | null {
  let raw = value.trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || !/^(www\.)?youtube\.com$/i.test(url.hostname)) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      raw = parts[0] === "channel" && /^UC[a-zA-Z0-9_-]{22}$/.test(parts[1] || "") ? parts[1] : parts[0] || "";
    } catch { return null; }
  }
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(raw)) return raw;
  if (/^@[a-zA-Z0-9._-]{3,30}$/.test(raw)) return raw;
  return null;
}

export function normalizeMonitorInput(value: unknown): Omit<MonitorSettings, "lastCheckedAt" | "tiktokLastCheckedAt"> | null {
  const parsed = monitorInputSchema.safeParse(value);
  if (!parsed.success) return null;
  const niche = normalizeNiche(parsed.data.niche);
  if (niche.length < 2) return null;
  const instagramHandles = [...new Set(parsed.data.instagramHandles.map(instagramAccount))];
  const youtubeChannels = [...new Set(parsed.data.youtubeChannels.map(youtubeChannel))];
  const tiktokHandles = [...new Set(parsed.data.tiktokHandles.map(tiktokAccount))];
  if (instagramHandles.includes(null) || youtubeChannels.includes(null) || tiktokHandles.includes(null)) return null;
  return { enabled: parsed.data.enabled, niche, area: parsed.data.area.replace(/\s+/g, " "), platform: parsed.data.platform,
    instagramHandles: instagramHandles as string[], youtubeChannels: youtubeChannels as string[], tiktokHandles: tiktokHandles as string[] };
}

export function safeBusinessWebsite(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

export function outreachDraft(business: string, niche: string, area: string): string {
  return `Hi ${business} team,\n\nI create ${niche} content for people around ${area}. I think there could be a useful fit with your business. Would you be open to discussing a small, paid creator collaboration?\n\nI can share examples and agree on a clear brief, deliverable, and price before we start.\n\nThanks,\n[Your name]`;
}
