import { allowAuthAttempt, getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { outreachAccess } from "@/lib/outreach-access";
import { dealResponse, dealSelect, parseNewDeal, readDealInput, type DealRow } from "./shared";

export async function GET(request: Request) {
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to see your deals." }, 401);
  try {
    const db = database();
    const access = await outreachAccess(request, db);
    const rows = await db.prepare(`${dealSelect} WHERE account_id = ? ORDER BY updated_at DESC LIMIT 50`).bind(account.id).all<DealRow>();
    return apiJson({ deals: (rows.results || []).map((row) => dealResponse(row, access.fullDraftAccess)) });
  } catch { return apiJson({ error: "Your deals could not be loaded." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to save a deal draft." }, 401);
  const db = database();
  const access = await outreachAccess(request, db);
  if (!access.fullDraftAccess) return apiJson({ error: "Subscribe to save outreach drafts." }, 402);
  const raw = await readDealInput(request);
  const input = raw && parseNewDeal(raw);
  if (!input) return apiJson({ error: "Check the business, website, handle, email source, and pitch." }, 400);
  try {
    // A checkout-return retry must reuse its existing draft before consuming quota.
    const existing = await db.prepare(`${dealSelect} WHERE account_id = ? AND platform = ? AND website = ? AND creator_handle = ? AND status = 'draft' AND created_at > ? ORDER BY created_at DESC LIMIT 1`)
      .bind(account.id, input.platform, input.website, input.creatorHandle, Date.now() - 86_400_000).first<DealRow>();
    if (existing) {
      await db.prepare("UPDATE creator_deals SET business = ?, contact_email = ?, contact_source_url = ?, pitch = ?, updated_at = ? WHERE id = ? AND account_id = ? AND status = 'draft'")
        .bind(input.business, input.contactEmail, input.contactSourceUrl, input.pitch, Date.now(), existing.id, account.id).run();
      const updated = await db.prepare(`${dealSelect} WHERE id = ? AND account_id = ?`).bind(existing.id, account.id).first<DealRow>();
      if (!updated || updated.status !== "draft") return apiJson({ error: "This deal has changed. Refresh your deals before editing it." }, 409);
      return apiJson({ deal: dealResponse(updated, access.fullDraftAccess) });
    }
    if (!await allowAuthAttempt(request, account.id, "deals_create")) return apiJson({ error: "Too many deal drafts. Try again later." }, 429);
    const recent = await db.prepare("SELECT COUNT(*) AS count FROM creator_deals WHERE account_id = ? AND created_at > ?")
      .bind(account.id, Date.now() - 86_400_000).first<{ count: number }>();
    if ((recent?.count || 0) >= 20) return apiJson({ error: "You've saved 20 deal drafts today. Come back tomorrow." }, 429);
    const id = crypto.randomUUID(), now = Date.now();
    await db.prepare("INSERT INTO creator_deals (id, account_id, platform, creator_handle, business, website, contact_email, contact_source_url, pitch, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)")
      .bind(id, account.id, input.platform, input.creatorHandle, input.business, input.website, input.contactEmail, input.contactSourceUrl, input.pitch, now, now).run();
    const row = await db.prepare(`${dealSelect} WHERE id = ? AND account_id = ?`).bind(id, account.id).first<DealRow>();
    return apiJson({ deal: dealResponse(row!, access.fullDraftAccess) }, 201);
  } catch { return apiJson({ error: "The deal draft could not be saved." }, 503); }
}
