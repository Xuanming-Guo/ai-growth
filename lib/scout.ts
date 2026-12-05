import { z } from "zod";

export const scoutPlatforms = ["tiktok", "instagram", "youtube"] as const;
export type ScoutPlatform = (typeof scoutPlatforms)[number];

const post = z.object({
  ordinal: z.number().int().min(1).max(10),
  note: z.string().trim().min(2).max(120),
  url: z.string().trim().max(300).default(""),
  dwell: z.enum(["under_2s", "2_to_5s", "over_5s"]),
  skipped: z.boolean(),
  observedAt: z.number().int().min(1_700_000_000_000),
}).strict();

export const scoutSubmission = z.object({
  consent: z.literal(true),
  platform: z.enum(scoutPlatforms),
  interest: z.string().trim().max(50).default(""),
  observations: z.array(post).length(10),
}).strict().superRefine((value, ctx) => {
  value.observations.forEach((item, index) => {
    if (item.ordinal !== index + 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["observations", index, "ordinal"], message: "Record posts in the order you saw them." });
    if (item.url && !canonicalScoutUrl(value.platform, item.url)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["observations", index, "url"], message: "Use a public post link from the selected platform." });
    if (index && item.observedAt < value.observations[index - 1].observedAt) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["observations", index, "observedAt"], message: "Post times must be in order." });
  });
});

/** No fetching or embedding: retain only a canonical public post URL. */
export function canonicalScoutUrl(platform: ScoutPlatform, value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    if (platform === "tiktok" && ["www.tiktok.com", "tiktok.com"].includes(host)) {
      const match = /^\/@[A-Za-z0-9._]{2,24}\/video\/([0-9]{10,24})\/?$/.exec(path);
      return match ? `https://www.tiktok.com${path.replace(/\/$/, "")}` : null;
    }
    if (platform === "instagram" && ["www.instagram.com", "instagram.com"].includes(host)) {
      const match = /^\/(reel|p)\/([A-Za-z0-9_-]{5,30})\/?$/.exec(path);
      return match ? `https://www.instagram.com/${match[1]}/${match[2]}/` : null;
    }
    if (platform === "youtube" && ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(host)) {
      const match = /^\/shorts\/([A-Za-z0-9_-]{11})\/?$/.exec(path);
      return match ? `https://www.youtube.com/shorts/${match[1]}` : null;
    }
    return null;
  } catch { return null; }
}
