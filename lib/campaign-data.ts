import { allocateEstimatedOwed } from "@/lib/campaign";
import { database } from "@/lib/server";

export type Campaign = { id: string; business: string; area: string; brief: string; offer: string; code: string; ratePence: number; budgetPence: number; contactEmail: string; redemptions: number; createdAt: number };
export type Entry = { id: string; handle: string; postUrl: string; views: number | null; viewsSource: string; checkedAt: number | null; createdAt: number; accountId: string };

const campaignColumns = "id, business, area, brief, offer, code, rate_pence AS ratePence, budget_pence AS budgetPence, contact_email AS contactEmail, redemptions, created_at AS createdAt";
const entryColumns = "id, handle, post_url AS postUrl, views, views_source AS viewsSource, checked_at AS checkedAt, created_at AS createdAt, account_id AS accountId";

export async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function campaignById(id: string): Promise<Campaign | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return database().prepare(`SELECT ${campaignColumns} FROM campaigns WHERE id = ?`).bind(id).first<Campaign>();
}

/** True when the request carries this campaign's private owner key (header x-owner-key). */
export async function isOwner(request: Request, id: string): Promise<boolean> {
  const key = request.headers.get("x-owner-key")?.trim() || "";
  if (!/^[0-9a-f]{64}$/.test(key)) return false;
  const row = await database().prepare("SELECT owner_key_hash AS hash FROM campaigns WHERE id = ?").bind(id).first<{ hash: string }>();
  return Boolean(row && row.hash === await sha256(key));
}

export async function entriesFor(campaignId: string): Promise<Entry[]> {
  const rows = await database().prepare(`SELECT ${entryColumns} FROM campaign_entries WHERE campaign_id = ? ORDER BY created_at LIMIT 500`).bind(campaignId).all<Entry>();
  return rows.results || [];
}

/** Public view: what a creator needs to decide to join, plus how much budget is left. */
export async function publicCampaign(campaign: Campaign) {
  const entries = await entriesFor(campaign.id);
  const estimatedOwed = allocateEstimatedOwed(entries, campaign.ratePence, campaign.budgetPence);
  const allocated = [...estimatedOwed.values()].reduce((sum, value) => sum + value, 0);
  const { contactEmail: _email, ...rest } = campaign;
  // Public leaderboard: the competition creators see before they apply.
  const leaderboard = entries.filter((entry) => entry.views !== null).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10)
    .map((entry) => ({ handle: entry.handle, views: entry.views || 0, earnedPence: estimatedOwed.get(entry.id) || 0, verified: entry.viewsSource === "instagram_public" }));
  return { ...rest, entries: entries.length, budgetLeftPence: Math.max(0, campaign.budgetPence - allocated), leaderboard };
}

export type Application = { id: string; accountId: string; handle: string; status: "applied" | "approved" | "passed"; createdAt: number };

export async function applicationFor(campaignId: string, accountId: string): Promise<Application | null> {
  return database().prepare("SELECT id, account_id AS accountId, handle, status, created_at AS createdAt FROM campaign_applications WHERE campaign_id = ? AND account_id = ?").bind(campaignId, accountId).first<Application>();
}
