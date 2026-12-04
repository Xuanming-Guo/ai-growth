import { env } from "cloudflare:workers";
import { apiJson, sameOrigin } from "@/lib/server";
import { handRunScanSchema, normalizeNiche } from "@/lib/trend-score";
import { saveTrendItems, scannedNiches, trendsForNiche, trendsForTopic } from "@/lib/trend-scan";

/** Public read: the scored scan for a niche (?niche=fashion) or the best match for a free-text topic (?topic=...). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const niche = params.get("niche")?.slice(0, 60) || "";
  const topic = params.get("topic")?.slice(0, 120) || "";
  const niches = await scannedNiches();
  const result = niche ? { niche: normalizeNiche(niche), items: await trendsForNiche(niche) }
    : topic ? await trendsForTopic(topic)
    : niches[0] ? { niche: niches[0], items: await trendsForNiche(niches[0]) }
    : { niche: "", items: [] };
  return apiJson({
    niche: result.niche,
    niches,
    youtubeScanEnabled: Boolean(env.YOUTUBE_API_KEY?.trim()),
    items: result.items.map(({ platform, url, format, note, creator, views, creatorMedianViews, source, observedAt, score, move }) => ({ platform, url, format, note, creator, views, creatorMedianViews, source, observedAt, score, move })),
  });
}

function tokenMatches(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

/** Team-only write: a hand-run scan. Requires SCAN_ADMIN_TOKEN as a server secret. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const expected = env.SCAN_ADMIN_TOKEN?.trim();
  if (!expected || expected.length < 16) return apiJson({ error: "Scan entry is switched off. Set SCAN_ADMIN_TOKEN (16+ characters) first." }, 503);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() || "";
  if (!tokenMatches(given, expected)) return apiJson({ error: "Wrong scan token." }, 401);
  if (Number(request.headers.get("content-length")) > 40_000) return apiJson({ error: "Send at most 40 posts at a time." }, 413);
  const parsed = handRunScanSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiJson({ error: "Check the niche and each row: link, format, views and usual views." }, 400);
  const now = Date.now();
  await saveTrendItems(parsed.data.items.map((item) => ({ ...item, niche: parsed.data.niche, source: "hand_run" as const, observedAt: now })));
  return apiJson({ niche: normalizeNiche(parsed.data.niche), saved: parsed.data.items.length }, 201);
}
