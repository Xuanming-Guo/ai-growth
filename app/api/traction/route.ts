import { apiJson, database } from "@/lib/server";

function timestamp(value: string | null): number | null {
  if (value === null || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const fromInput = params.get("from"), toInput = params.get("to");
  const from = fromInput === null ? 0 : timestamp(fromInput);
  const to = toInput === null ? Date.now() + 1 : timestamp(toInput);
  if (from === null || to === null || from >= to) return apiJson({ error: "Use valid UTC from and to dates, with from before to." }, 400);

  const db = database();
  const row = await db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN created_at >= ? AND created_at < ? THEN 1 ELSE 0 END), 0) AS savedReels,
    COALESCE(SUM(CASE WHEN created_at >= ? AND created_at < ? AND instagram_url IS NULL THEN 1 ELSE 0 END), 0) AS awaitingLinks,
    COUNT(DISTINCT CASE WHEN created_at >= ? AND created_at < ? THEN LOWER(TRIM(email)) END) AS distinctEnteredEmails,
    COALESCE(SUM(CASE WHEN instagram_url IS NOT NULL AND published_at >= ? AND published_at < ? THEN 1 ELSE 0 END), 0) AS linkedReels,
    COUNT(DISTINCT CASE WHEN instagram_url IS NOT NULL AND published_at >= ? AND published_at < ? THEN LOWER(TRIM(email)) END) AS distinctLinkedEmails,
    COALESCE(SUM(CASE WHEN created_at >= ? AND created_at < ? AND referred_by_project_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS referredSaves,
    COALESCE(SUM(CASE WHEN instagram_url IS NOT NULL AND published_at >= ? AND published_at < ? AND metric_source = 'meta' THEN 1 ELSE 0 END), 0) AS instagramVerifiedLinks
    FROM projects`)
    .bind(from, to, from, to, from, to, from, to, from, to, from, to, from, to)
    .first<{ savedReels: number; awaitingLinks: number; distinctEnteredEmails: number; linkedReels: number; distinctLinkedEmails: number; referredSaves: number; instagramVerifiedLinks: number }>();
  const plans = await db.prepare("SELECT COUNT(DISTINCT session_id) AS planMakers, COUNT(*) AS plansCreated FROM plan_events WHERE created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ planMakers: number; plansCreated: number }>();
  const exports = await db.prepare("SELECT COUNT(DISTINCT session_id) AS exportMakers, COUNT(*) AS exportsCompleted FROM export_events WHERE created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ exportMakers: number; exportsCompleted: number }>();
  const firstPlans = await db.prepare("SELECT COUNT(*) AS newPlanSessions FROM (SELECT session_id, MIN(created_at) AS firstAt FROM plan_events GROUP BY session_id) WHERE firstAt >= ? AND firstAt < ?")
    .bind(from, to).first<{ newPlanSessions: number }>();
  const accounts = await db.prepare("SELECT COUNT(*) AS accountsCreated FROM auth_accounts WHERE created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ accountsCreated: number }>();
  const waitlist = await db.prepare("SELECT COUNT(*) AS waitlistEmails FROM pilot_interest WHERE created_at >= ? AND created_at < ? AND email NOT LIKE '%@example.com'")
    .bind(from, to).first<{ waitlistEmails: number }>();
  return apiJson({
    window: { from: fromInput, to: toInput },
    ...plans,
    ...exports,
    ...firstPlans,
    ...accounts,
    ...waitlist,
    ...row,
    definitions: {
      waitlistEmails: "Distinct, self-entered waitlist email addresses first saved during this window, excluding example.com test addresses; addresses are not verified and are not product users.",
      planMakers: "Distinct browser sessions that successfully made a filming plan; these are not verified people.",
      plansCreated: "Successful filming plans made during this window; repeat plans by one browser are included.",
      exportMakers: "Distinct browser sessions that reported a playable in-browser Reel export; these are not verified people or downloads.",
      exportsCompleted: "Playable in-browser Reel exports reported during this window; repeat exports by one browser are included.",
      newPlanSessions: "Browser sessions whose first recorded successful plan happened during this window; one person may use more than one browser.",
      accountsCreated: "Email and password accounts created during this window. Email addresses are not verified.",
      savedReels: "Final video saved on Sendwise during this window.",
      awaitingLinks: "Reels saved during this window that do not currently have an Instagram link; this does not prove whether the creator posted elsewhere.",
      distinctEnteredEmails: "Distinct self-entered creator emails with a saved Reel; emails are not verified.",
      linkedReels: "Instagram Reel links added during this window; the links are creator submitted.",
      distinctLinkedEmails: "Distinct self-entered creator emails that added a link.",
      referredSaves: "Saved Reels attributed to a different creator's Reel page.",
      instagramVerifiedLinks: "Linked Reels with a matching owned-account Meta insights sync.",
    },
  });
}
