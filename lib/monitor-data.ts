import { env } from "cloudflare:workers";
import { publicCampaign, type Campaign } from "./campaign-data.ts";
import { cachedLocalBusinesses } from "./monitor-business.ts";
import type { MonitorSettings } from "./monitor.ts";
import { database } from "./server.ts";
import { nicheMatches } from "./trend-score.ts";

type SettingsRow = { enabled: number; niche: string; area: string; platform: "instagram" | "youtube"; instagramHandlesJson: string; youtubeChannelsJson: string; tiktokHandlesJson: string; lastCheckedAt: number | null; tiktokLastCheckedAt: number | null };
const sources = () => ({ youtube: Boolean(env.YOUTUBE_API_KEY?.trim()), instagram: Boolean(env.APIFY_TOKEN?.trim()), tiktok: true, businessResearch: Boolean(env.ANTHROPIC_API_KEY?.trim()) });

export async function readMonitorSettings(accountId: string): Promise<MonitorSettings | null> {
  const row = await database().prepare("SELECT enabled, niche, area, platform, instagram_handles_json AS instagramHandlesJson, youtube_channels_json AS youtubeChannelsJson, tiktok_handles_json AS tiktokHandlesJson, last_checked_at AS lastCheckedAt, tiktok_last_checked_at AS tiktokLastCheckedAt FROM monitor_settings WHERE account_id = ?")
    .bind(accountId).first<SettingsRow>();
  if (!row) return null;
  const parse = (value: string): string[] => { try { const list = JSON.parse(value); return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []; } catch { return []; } };
  return { enabled: Boolean(row.enabled), niche: row.niche, area: row.area, platform: row.platform,
    instagramHandles: parse(row.instagramHandlesJson), youtubeChannels: parse(row.youtubeChannelsJson), tiktokHandles: parse(row.tiktokHandlesJson), lastCheckedAt: row.lastCheckedAt, tiktokLastCheckedAt: row.tiktokLastCheckedAt };
}

export async function monitorState(accountId: string) {
  const settings = await readMonitorSettings(accountId);
  if (!settings?.enabled) return { settings, sources: sources(), alerts: [], discoveries: [], campaigns: [], businesses: [], outreach: [], businessResearchStatus: "" };
  const db = database();
  const [alerts, discoveries, outreach, campaigns, businessResearch] = await Promise.all([
    db.prepare("SELECT url, title, creator, platform, views, usual_views AS usualViews, score, posted_at AS postedAt, observed_at AS observedAt, source FROM monitor_alerts WHERE account_id = ? ORDER BY observed_at DESC LIMIT 30")
      .bind(accountId).all<{ url: string; title: string; creator: string; platform: string; views: number; usualViews: number; score: number; postedAt: number | null; observedAt: number; source: string }>(),
    db.prepare("SELECT handle, video_id AS videoId, url, caption, views, posted_at AS postedAt, first_seen_at AS firstSeenAt, last_seen_at AS lastSeenAt, sample_median_views AS sampleMedianViews FROM monitor_tiktok_discoveries WHERE account_id = ? ORDER BY first_seen_at DESC, video_id DESC LIMIT 50")
      .bind(accountId).all<{ handle: string; videoId: string; url: string; caption: string; views: number | null; postedAt: number | null; firstSeenAt: number; lastSeenAt: number; sampleMedianViews: number | null }>(),
    db.prepare("SELECT id, business, website, draft, status, created_at AS createdAt FROM monitor_outreach WHERE account_id = ? ORDER BY created_at DESC LIMIT 30")
      .bind(accountId).all<{ id: string; business: string; website: string; draft: string; status: string; createdAt: number }>(),
    db.prepare("SELECT id, business, area, brief, offer, code, rate_pence AS ratePence, budget_pence AS budgetPence, contact_email AS contactEmail, redemptions, created_at AS createdAt FROM campaigns ORDER BY created_at DESC LIMIT 30")
      .all<Campaign>(),
    cachedLocalBusinesses(settings.niche, settings.area).catch(() => null),
  ]);
  const matchingCampaigns = (await Promise.all((campaigns.results || []).filter((campaign) => {
    const local = campaign.area.toLowerCase().includes(settings.area.toLowerCase()) || settings.area.toLowerCase().includes(campaign.area.toLowerCase());
    return local && nicheMatches(settings.niche, `${campaign.business} ${campaign.brief} ${campaign.offer}`);
  }).map(publicCampaign))).filter((campaign) => campaign.budgetLeftPence > 0)
    .map(({ id, business, area, brief, offer, ratePence, budgetLeftPence }) => ({ id, business, area, brief, offer, ratePence, budgetLeftPence }));
  return { settings, sources: sources(), alerts: (alerts.results || []).map((row) => ({ ...row, score: row.score / 10 })), discoveries: discoveries.results || [],
    campaigns: matchingCampaigns, businesses: businessResearch?.leads || [], outreach: outreach.results || [],
    businessResearchStatus: businessResearch?.status === "available" ? "Research found no cited local businesses yet." : businessResearch?.status || "Check now to look for potential local partners." };
}
