import { z } from "zod";

// Pure helpers for the trend scan: no Workers bindings, so node tests can import them.

export type TrendMove = "up" | "flat" | "down";
export type TrendItem = {
  niche: string; platform: "instagram" | "youtube"; url: string; format: string; note: string; creator: string;
  views: number; creatorMedianViews: number; source: "hand_run" | "youtube_api" | "instagram_public"; observedAt: number;
  publishedAt?: number | null;
};
export type ScoredTrend = TrendItem & { score: number; move: TrendMove };

export function sourceLabel(source: string): string {
  return source === "youtube_api" ? "YouTube scan" : source === "instagram_public" ? "Instagram public data" : "hand-run scan";
}

/** "Fashion & Beauty " -> "fashion & beauty"; keeps niches comparable across entries. */
export function normalizeNiche(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9& ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

export function median(values: number[]): number {
  const sorted = values.filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Views against the creator's usual views. 1.0 = a normal post for that account. */
export function trendScore(views: number, creatorMedianViews: number): number {
  if (!(creatorMedianViews > 0) || !(views >= 0)) return 0;
  return Math.round((views / creatorMedianViews) * 10) / 10;
}

// ponytail: fixed cut-offs. Tune once there are enough scored posts to see the real spread.
export function trendMove(score: number): TrendMove {
  if (score >= 1.5) return "up";
  if (score < 0.8) return "down";
  return "flat";
}

export function scoreTrends(items: TrendItem[]): ScoredTrend[] {
  return items
    .map((item) => { const score = trendScore(item.views, item.creatorMedianViews); return { ...item, score, move: trendMove(score) }; })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

// Words that place a free-text topic in a scanned niche. ponytail: a short hand list; extend as new niches get scanned.
const nicheWords: Record<string, string[]> = {
  fashion: ["fashion", "outfit", "outfits", "fits", "fit", "style", "styling", "clothes", "ootd", "grwm", "wardrobe", "thrift", "haul", "streetwear", "going-out", "dress"],
  beauty: ["beauty", "makeup", "skincare", "skin", "hair", "nails", "lashes", "glow", "grwm"],
  fitness: ["fitness", "gym", "workout", "workouts", "lifting", "training", "pilates", "running", "glutes"],
  food: ["food", "recipe", "recipes", "cooking", "meal", "meals", "eat", "baking"],
  study: ["study", "studying", "uni", "revision", "exam", "exams", "student"],
};

/** A scan niche matches a creator's topic when either contains the other, or the topic uses one of that niche's words. */
export function nicheMatches(niche: string, topic: string): boolean {
  const a = normalizeNiche(niche), b = normalizeNiche(topic);
  if (!a || !b) return false;
  if (b.includes(a) || a.includes(b)) return true;
  const topicWords = new Set(topic.toLowerCase().split(/[^a-z-]+/).flatMap((word) => [word, ...word.split("-")]));
  const keywords = [...a.split(" "), ...Object.entries(nicheWords).filter(([name]) => a.split(" ").includes(name)).flatMap(([, words]) => words)];
  return keywords.some((word) => word.length > 2 && topicWords.has(word));
}

const count = z.number().int().min(0).max(5_000_000_000);
export const handRunScanSchema = z.object({
  niche: z.string().trim().min(2).max(40),
  items: z.array(z.object({
    platform: z.enum(["instagram", "youtube"]),
    url: z.string().trim().url().max(250),
    format: z.string().trim().min(2).max(120),
    note: z.string().trim().max(160).default(""),
    creator: z.string().trim().max(80).default(""),
    views: count,
    creatorMedianViews: count.min(1),
  })).min(1).max(40),
});
export type HandRunScan = z.infer<typeof handRunScanSchema>;

/**
 * Parse pasted rows: url, format, views, creator usual views, creator, note.
 * Tabs or commas; a header row and blank lines are skipped. Numbers may use 1,234 / 12k / 1.2m.
 */
export function parseScanRows(text: string): { rows: HandRunScan["items"]; errors: string[] } {
  const rows: HandRunScan["items"] = [], errors: string[] = [];
  const number = (raw: string) => {
    const clean = raw.trim().toLowerCase().replace(/,/g, "");
    const match = /^(\d+(?:\.\d+)?)([km])?$/.exec(clean);
    if (!match) return NaN;
    return Math.round(Number(match[1]) * (match[2] === "m" ? 1_000_000 : match[2] === "k" ? 1_000 : 1));
  };
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || /^\s*url\b/i.test(line)) return;
    // ponytail: plain split, no quoted-comma support; anything after the 5th cell is joined back into the note.
    const cells = line.split(line.includes("\t") ? "\t" : ",").map((cell) => cell.trim());
    const [url = "", format = "", views = "", usual = "", creator = ""] = cells;
    const note = cells.slice(5).join(", ");
    const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
    const platform = /instagram\.com$/.test(host) ? "instagram" : /(youtube\.com|youtu\.be)$/.test(host) ? "youtube" : null;
    const parsed = { platform, url, format, note, creator, views: number(views), creatorMedianViews: number(usual) };
    if (!platform) errors.push(`Line ${index + 1}: use an Instagram or YouTube link.`);
    else if (!(parsed.views >= 0) || !(parsed.creatorMedianViews >= 1)) errors.push(`Line ${index + 1}: views and usual views must be numbers.`);
    else if (format.length < 2) errors.push(`Line ${index + 1}: add a short format name.`);
    else rows.push(parsed as HandRunScan["items"][number]);
  });
  return { rows, errors };
}
