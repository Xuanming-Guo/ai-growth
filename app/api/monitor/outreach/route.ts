import { getAccount } from "@/lib/auth";
import { outreachDraft, safeBusinessWebsite } from "@/lib/monitor";
import { readMonitorSettings } from "@/lib/monitor-data";
import { apiJson, database, safeId, sameOrigin } from "@/lib/server";
import { outreachAccess } from "@/lib/outreach-access";

async function input(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 2_000) return null;
  try { const value = JSON.parse(text); return value && typeof value === "object" && !Array.isArray(value) ? value : null; } catch { return null; }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to save outreach." }, 401);
  if (!(await outreachAccess(request, database())).fullDraftAccess) return apiJson({ error: "Subscribe in My deals to create outreach drafts." }, 402);
  const settings = await readMonitorSettings(account.id);
  if (!settings?.enabled) return apiJson({ error: "Turn on monitoring first." }, 409);
  const body = await input(request);
  const business = typeof body?.business === "string" ? body.business.trim().replace(/\s+/g, " ") : "";
  const website = safeBusinessWebsite(body?.website);
  if (business.length < 2 || business.length > 100 || !website) return apiJson({ error: "Add a business name and HTTPS website." }, 400);
  const db = database();
  const count = await db.prepare("SELECT COUNT(*) AS count FROM monitor_outreach WHERE account_id = ? AND created_at > ?")
    .bind(account.id, Date.now() - 86_400_000).first<{ count: number }>();
  if ((count?.count || 0) >= 20) return apiJson({ error: "You've made 20 drafts today. Come back tomorrow." }, 429);
  const id = crypto.randomUUID(), now = Date.now();
  try {
    await db.prepare("INSERT INTO monitor_outreach (id, account_id, business, website, draft, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)")
      .bind(id, account.id, business, website, outreachDraft(business, settings.niche, settings.area), now, now).run();
    return apiJson({ id }, 201);
  } catch { return apiJson({ error: "The draft could not be saved." }, 503); }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to update outreach." }, 401);
  const body = await input(request);
  const id = body?.id, status = body?.status;
  if (typeof id !== "string" || !safeId(id) || (status !== "sent" && status !== "replied")) return apiJson({ error: "Invalid outreach update." }, 400);
  const expected = status === "sent" ? "draft" : "sent";
  const result = await database().prepare("UPDATE monitor_outreach SET status = ?, updated_at = ? WHERE id = ? AND account_id = ? AND status = ?")
    .bind(status, Date.now(), id, account.id, expected).run();
  if (!result.meta.changes) return apiJson({ error: "Draft not found or already updated." }, 404);
  return apiJson({ ok: true });
}
