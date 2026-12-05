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
  const accounts = await db.prepare("SELECT COUNT(*) AS accountsCreated FROM auth_accounts WHERE created_at >= ? AND created_at < ? AND email NOT LIKE '%@example.com'")
    .bind(from, to).first<{ accountsCreated: number }>();
  const waitlist = await db.prepare("SELECT COUNT(*) AS waitlistEmails FROM pilot_interest WHERE created_at >= ? AND created_at < ? AND email NOT LIKE '%@example.com'")
    .bind(from, to).first<{ waitlistEmails: number }>();
  const strategyPlans = await db.prepare("SELECT COUNT(*) AS strategiesCreated, COUNT(DISTINCT account_id) AS strategyCreators FROM strategy_plans WHERE created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ strategiesCreated: number; strategyCreators: number }>();
  const strategyPosts = await db.prepare("SELECT COUNT(*) AS strategyPublishedLinks, COUNT(DISTINCT account_id) AS strategyPublishers, COUNT(DISTINCT CASE WHEN brief_index IS NOT NULL THEN account_id END) AS creatorsWhoPublishedABrief FROM strategy_posts WHERE kind = 'published' AND created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ strategyPublishedLinks: number; strategyPublishers: number; creatorsWhoPublishedABrief: number }>();
  const strategyResults = await db.prepare("SELECT COUNT(*) AS strategyResultReadings, COUNT(DISTINCT account_id) AS creatorsRecordingResults FROM strategy_metrics WHERE observed_at >= ? AND observed_at < ?")
    .bind(from, to).first<{ strategyResultReadings: number; creatorsRecordingResults: number }>();
  const strategyVideos = await db.prepare("SELECT COUNT(*) AS strategyVideoReviews, COUNT(DISTINCT account_id) AS creatorsReviewingVideo FROM strategy_videos WHERE created_at >= ? AND created_at < ?")
    .bind(from, to).first<{ strategyVideoReviews: number; creatorsReviewingVideo: number }>();
  const strategyReturns = await db.prepare("SELECT COUNT(DISTINCT p.account_id) AS creatorsReturningToAct FROM strategy_plans p WHERE p.created_at >= ? AND p.created_at < ? AND (EXISTS (SELECT 1 FROM strategy_actions a WHERE a.plan_id = p.id AND a.completed_at >= p.created_at + 21600000) OR EXISTS (SELECT 1 FROM strategy_posts s WHERE s.plan_id = p.id AND s.kind = 'published' AND s.created_at >= p.created_at + 21600000) OR EXISTS (SELECT 1 FROM strategy_videos v WHERE v.plan_id = p.id AND v.created_at >= p.created_at + 21600000))")
    .bind(from, to).first<{ creatorsReturningToAct: number }>();
  const monitoring = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM monitor_settings m JOIN auth_accounts a ON a.id = m.account_id WHERE a.email NOT LIKE '%@example.com' AND m.enabled = 1 AND m.created_at >= ?1 AND m.created_at < ?2) AS newMonitoringAccounts,
    (SELECT COUNT(*) FROM monitor_settings m JOIN auth_accounts a ON a.id = m.account_id WHERE a.email NOT LIKE '%@example.com' AND m.last_checked_at >= ?1 AND m.last_checked_at < ?2) AS monitoringAccountsChecked,
    (SELECT COUNT(DISTINCT url) FROM monitor_alerts WHERE observed_at >= ?1 AND observed_at < ?2) AS publicBreakoutPosts,
    (SELECT COUNT(*) FROM monitor_outreach WHERE created_at >= ?1 AND created_at < ?2) AS outreachDrafts,
    (SELECT COUNT(*) FROM monitor_outreach WHERE status = 'replied' AND updated_at >= ?1 AND updated_at < ?2) AS selfReportedBrandReplies`)
    .bind(from, to).first<{ newMonitoringAccounts: number; monitoringAccountsChecked: number; publicBreakoutPosts: number; outreachDrafts: number; selfReportedBrandReplies: number }>();
  const dealPipeline = await db.prepare(`SELECT
    COUNT(*) AS dealDraftsSaved,
    COUNT(DISTINCT d.account_id) AS creatorsWithDealDrafts,
    COALESCE(SUM(CASE WHEN d.status IN ('sent', 'replied', 'agreed', 'paid') THEN 1 ELSE 0 END), 0) AS dealsMarkedSent,
    COALESCE(SUM(CASE WHEN d.status IN ('replied', 'agreed', 'paid') THEN 1 ELSE 0 END), 0) AS dealsMarkedReplied,
    COALESCE(SUM(CASE WHEN d.status IN ('agreed', 'paid') THEN 1 ELSE 0 END), 0) AS dealsMarkedAgreed,
    COALESCE(SUM(CASE WHEN d.status = 'paid' THEN 1 ELSE 0 END), 0) AS dealsMarkedPaid
    FROM creator_deals d JOIN auth_accounts a ON a.id = d.account_id
    WHERE d.created_at >= ? AND d.created_at < ? AND a.email NOT LIKE '%@example.com'`)
    .bind(from, to).first<{ dealDraftsSaved: number; creatorsWithDealDrafts: number; dealsMarkedSent: number; dealsMarkedReplied: number; dealsMarkedAgreed: number; dealsMarkedPaid: number }>();
  // Funnel activity. Forms, self-declared budgets and creator-entered links are not payments or signed commitments.
  const funnel = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM proof_cards WHERE created_at >= ?1 AND created_at < ?2) AS proofCards,
    (SELECT COUNT(DISTINCT handle) FROM proof_cards WHERE created_at >= ?1 AND created_at < ?2) AS proofHandles,
    (SELECT COUNT(*) FROM pitches WHERE created_at >= ?1 AND created_at < ?2) AS pitchesWritten,
    (SELECT COUNT(DISTINCT account_id) FROM pitches WHERE created_at >= ?1 AND created_at < ?2) AS creatorsPitching,
    (SELECT COUNT(*) FROM brand_interest WHERE created_at >= ?1 AND created_at < ?2 AND email NOT LIKE '%@example.%') AS brandInterestForms,
    (SELECT COUNT(*) FROM campaigns WHERE created_at >= ?1 AND created_at < ?2 AND contact_email NOT LIKE '%@example.%') AS localCampaigns,
    (SELECT COALESCE(SUM(budget_pence), 0) FROM campaigns WHERE created_at >= ?1 AND created_at < ?2 AND contact_email NOT LIKE '%@example.%') AS selfDeclaredCampaignBudgetPence,
    (SELECT COUNT(*) FROM campaign_entries WHERE created_at >= ?1 AND created_at < ?2) AS campaignPosts,
    (SELECT COUNT(*) FROM campaign_entries WHERE created_at >= ?1 AND created_at < ?2 AND views_source = 'instagram_public') AS campaignPostsWithPublicViews,
    (SELECT COALESCE(SUM(redemptions), 0) FROM campaigns WHERE created_at >= ?1 AND created_at < ?2) AS tillRedemptions`)
    .bind(from, to).first<{ proofCards: number; proofHandles: number; pitchesWritten: number; creatorsPitching: number; brandInterestForms: number; localCampaigns: number; selfDeclaredCampaignBudgetPence: number; campaignPosts: number; campaignPostsWithPublicViews: number; tillRedemptions: number }>();
  return apiJson({
    window: { from: fromInput, to: toInput },
    ...funnel,
    ...plans,
    ...exports,
    ...firstPlans,
    ...accounts,
    ...waitlist,
    ...strategyPlans,
    ...strategyPosts,
    ...strategyResults,
    ...strategyVideos,
    ...strategyReturns,
    ...monitoring,
    ...dealPipeline,
    ...row,
    definitions: {
      proofCards: "Proof cards created during this window; one creator may create several and manually entered views are not verified.",
      proofHandles: "Distinct self-entered Instagram handles on proof cards; handle ownership is not verified.",
      pitchesWritten: "Pitches generated during this window; this does not prove a brand was contacted or replied.",
      creatorsPitching: "Distinct signed-in accounts that generated a pitch; email addresses are not verified.",
      brandInterestForms: "Brand interest form submissions; these are neither signed letters of intent nor paying customers.",
      localCampaigns: "Campaign forms submitted; business identity and payment commitment are not verified.",
      selfDeclaredCampaignBudgetPence: "Sum of budgets entered on campaign forms; no funds are reserved or collected by ABG.",
      campaignPosts: "Creator-submitted Instagram links; posting and ownership are not verified by this count.",
      campaignPostsWithPublicViews: "Creator-submitted campaign links whose view counts were independently read from public Instagram reels; this is not payment evidence.",
      tillRedemptions: "Business-side button presses indicating a code redemption; not independently audited sales.",
      waitlistEmails: "Distinct, self-entered waitlist email addresses first saved during this window, excluding example.com test addresses; addresses are not verified and are not product users.",
      planMakers: "Distinct browser sessions that successfully made a filming plan; these are not verified people.",
      plansCreated: "Successful filming plans made during this window; repeat plans by one browser are included.",
      exportMakers: "Distinct browser sessions that reported a playable in-browser Reel export; these are not verified people or downloads.",
      exportsCompleted: "Playable in-browser Reel exports reported during this window; repeat exports by one browser are included.",
      newPlanSessions: "Browser sessions whose first recorded successful plan happened during this window; one person may use more than one browser.",
      accountsCreated: "Email and password accounts created during this window, excluding example.com QA addresses. Email addresses are not verified.",
      savedReels: "Final video saved on ABG during this window.",
      awaitingLinks: "Reels saved during this window that do not currently have an Instagram link; this does not prove whether the creator posted elsewhere.",
      distinctEnteredEmails: "Distinct self-entered creator emails with a saved Reel; emails are not verified.",
      linkedReels: "Instagram Reel links added during this window; the links are creator submitted.",
      distinctLinkedEmails: "Distinct self-entered creator emails that added a link.",
      referredSaves: "Saved Reels attributed to a different creator's Reel page.",
      instagramVerifiedLinks: "Linked Reels with a matching owned-account Meta insights sync.",
      strategiesCreated: "Saved launch or growth strategies created during this window; repeated plans from one account are included.",
      strategyCreators: "Distinct signed-in accounts that finished and saved a strategy during this window. Emails are not verified.",
      strategyPublishedLinks: "Creator-submitted published links attached to a strategy during this window; links are not independently verified.",
      strategyPublishers: "Distinct signed-in accounts adding a published link to a strategy during this window.",
      creatorsWhoPublishedABrief: "Distinct signed-in accounts attaching a published link to one of the strategy's three briefs; association is self-reported.",
      strategyResultReadings: "Dated result readings saved during this window, including self-reported and public YouTube counts; inspect source per reading.",
      creatorsRecordingResults: "Distinct signed-in accounts that saved a result reading during this window.",
      strategyVideoReviews: "Uploaded videos with completed frame-based AI review during this window.",
      creatorsReviewingVideo: "Distinct signed-in accounts completing a frame-based AI video review during this window.",
      creatorsReturningToAct: "Distinct accounts that created a strategy during this window and completed an action, linked a published post, or reviewed a video at least six hours later. This does not count passive page visits.",
      newMonitoringAccounts: "Currently opted-in monitoring accounts whose settings were first saved during this window. An account may have initially saved settings while monitoring was off.",
      monitoringAccountsChecked: "Accounts whose most recent manual monitoring check occurred during this window; this does not prove every connected source returned results.",
      publicBreakoutPosts: "Distinct public post links shown as breakout alerts during this window; results depend on available sources and are not creator customers.",
      outreachDrafts: "Outreach drafts created during this window. This does not mean the creator sent them.",
      selfReportedBrandReplies: "Drafts marked replied by creators during this window. Replies are self-reported and are not verified deals or payments.",
      dealDraftsSaved: "Deal opportunities created by signed-in accounts during this window, excluding example.com test accounts. These are drafts, not sent pitches.",
      creatorsWithDealDrafts: "Distinct signed-in accounts that saved a deal opportunity during this window. Email and social-account ownership are unverified.",
      dealsMarkedSent: "Opportunities created in this window currently marked sent or later. Sending is self-reported, not independently verified.",
      dealsMarkedReplied: "Opportunities created in this window currently marked replied or later. Replies are self-reported.",
      dealsMarkedAgreed: "Opportunities created in this window currently marked agreed or paid. Agreements are self-reported, not signed letters of intent.",
      dealsMarkedPaid: "Opportunities created in this window currently marked paid. ABG has not verified or processed these payments.",
    },
  });
}
