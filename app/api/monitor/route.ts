import { getAccount } from "@/lib/auth";
import { monitorState, readMonitorSettings } from "@/lib/monitor-data";
import { normalizeMonitorInput } from "@/lib/monitor";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { outreachAccess, protectOutreachDraft } from "@/lib/outreach-access";

export async function GET(request: Request) {
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to view monitoring." }, 401);
  try {
    const access = await outreachAccess(request, database());
    const state = await monitorState(account.id);
    return apiJson({ ...state, outreach: state.outreach.map(({ draft, ...item }) => {
      const protectedDraft = protectOutreachDraft(draft, access.fullDraftAccess);
      return { ...item, draft: protectedDraft.draft ?? protectedDraft.draftPreview,
        draftLocked: protectedDraft.draftLocked };
    }) });
  }
  catch { return apiJson({ error: "Monitoring could not be loaded right now." }, 503); }
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to save monitoring." }, 401);
  const text = await request.text();
  if (text.length > 4_000) return apiJson({ error: "Keep your watchlist short." }, 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return apiJson({ error: "Invalid settings." }, 400); }
  const settings = normalizeMonitorInput(body);
  if (!settings) return apiJson({ error: "Add a niche, area, and valid account handles (up to five each)." }, 400);
  try {
    const previous = await readMonitorSettings(account.id);
    const unchanged = previous && previous.enabled === settings.enabled && previous.niche === settings.niche && previous.area === settings.area && previous.platform === settings.platform
      && JSON.stringify(previous.instagramHandles) === JSON.stringify(settings.instagramHandles) && JSON.stringify(previous.youtubeChannels) === JSON.stringify(settings.youtubeChannels);
    const sameTiktokHandles = previous && JSON.stringify(previous.tiktokHandles) === JSON.stringify(settings.tiktokHandles);
    const now = Date.now();
    if (previous) {
      await database().prepare(`UPDATE monitor_settings SET enabled = ?, niche = ?, area = ?, platform = ?, instagram_handles_json = ?, youtube_channels_json = ?, tiktok_handles_json = ?, last_checked_at = ?, tiktok_last_checked_at = ?, updated_at = ? WHERE account_id = ?`)
        .bind(settings.enabled ? 1 : 0, settings.niche, settings.area, settings.platform, JSON.stringify(settings.instagramHandles), JSON.stringify(settings.youtubeChannels), JSON.stringify(settings.tiktokHandles), unchanged ? previous.lastCheckedAt : null, sameTiktokHandles ? previous.tiktokLastCheckedAt : null, now, account.id).run();
    } else {
      await database().prepare(`INSERT INTO monitor_settings (account_id, enabled, niche, area, platform, instagram_handles_json, youtube_channels_json, tiktok_handles_json, last_checked_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`)
        .bind(account.id, settings.enabled ? 1 : 0, settings.niche, settings.area, settings.platform, JSON.stringify(settings.instagramHandles), JSON.stringify(settings.youtubeChannels), JSON.stringify(settings.tiktokHandles), now, now).run();
    }
    return apiJson({ ok: true });
  } catch (cause) { console.warn("Monitoring save failed:", cause instanceof Error ? cause.message : "unknown error"); return apiJson({ error: "Monitoring settings could not be saved right now." }, 503); }
}
