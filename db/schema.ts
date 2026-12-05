import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const creators = sqliteTable("creators", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  niche: text("niche").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("creators_session_idx").on(table.sessionId)]);

export const duels = sqliteTable("duels", {
  id: text("id").primaryKey(),
  parentId: text("parent_id"),
  creatorAId: text("creator_a_id").notNull().references(() => creators.id),
  creatorBId: text("creator_b_id").references(() => creators.id),
  prompt: text("prompt").notNull(),
  hookA: text("hook_a").notNull(),
  hookB: text("hook_b"),
  captionA: text("caption_a").notNull().default(""),
  captionB: text("caption_b").notNull().default(""),
  videoAKey: text("video_a_key").notNull(),
  videoBKey: text("video_b_key"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("duels_creator_a_idx").on(table.creatorAId), index("duels_creator_b_idx").on(table.creatorBId), index("duels_parent_idx").on(table.parentId)]);

export const votes = sqliteTable("votes", {
  duelId: text("duel_id").notNull().references(() => duels.id),
  sessionId: text("session_id").notNull(),
  phase: integer("phase").notNull(),
  choice: text("choice").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.duelId, table.sessionId, table.phase] }),
  index("votes_duel_phase_idx").on(table.duelId, table.phase),
]);

export const pilotInterest = sqliteTable("pilot_interest", {
  email: text("email").primaryKey(),
  createdAt: integer("created_at").notNull(),
  socialProfile: text("social_profile"),
});

export const coachRequests = sqliteTable("coach_requests", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  action: text("action").notNull(),
  status: text("status").notNull().default("success"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("coach_requests_session_time_idx").on(table.sessionId, table.createdAt), index("coach_requests_time_idx").on(table.createdAt)]);

export const planEvents = sqliteTable("plan_events", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  source: text("source").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("plan_events_time_session_idx").on(table.createdAt, table.sessionId)]);

export const exportEvents = sqliteTable("export_events", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("export_events_time_session_idx").on(table.createdAt, table.sessionId)]);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  goal: text("goal").notNull(),
  title: text("title").notNull(),
  caption: text("caption").notNull(),
  storyboardJson: text("storyboard_json").notNull(),
  editJson: text("edit_json").notNull(),
  videoKey: text("video_key").notNull(),
  videoType: text("video_type").notNull(),
  thumbnailKey: text("thumbnail_key"),
  manageTokenHash: text("manage_token_hash"),
  referredByProjectId: text("referred_by_project_id"),
  experimentParentId: text("experiment_parent_id"),
  instagramUrl: text("instagram_url"),
  publishedAt: integer("published_at"),
  reportedViews: integer("reported_views"),
  reportedShares: integer("reported_shares"),
  verifiedViews: integer("verified_views"),
  metricSource: text("metric_source").notNull().default("none"),
  metricUpdatedAt: integer("metric_updated_at"),
  metaMediaId: text("meta_media_id"),
  metaInsightsJson: text("meta_insights_json"),
  metaSyncedAt: integer("meta_synced_at"),
  analysisJson: text("analysis_json"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("projects_session_idx").on(table.sessionId), index("projects_public_idx").on(table.instagramUrl, table.reportedViews), index("projects_referrer_idx").on(table.referredByProjectId), index("projects_experiment_parent_idx").on(table.experimentParentId)]);

export const projectMetrics = sqliteTable("project_metrics", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  views: integer("views").notNull(),
  shares: integer("shares"),
  observedAt: integer("observed_at").notNull(),
}, (table) => [index("project_metrics_project_time_idx").on(table.projectId, table.observedAt)]);

export const instagramConnections = sqliteTable("instagram_connections", {
  sessionId: text("session_id").primaryKey(),
  instagramUserId: text("instagram_user_id").notNull(),
  username: text("username").notNull(),
  tokenCipher: text("token_cipher").notNull(),
  tokenExpiresAt: integer("token_expires_at").notNull(),
  connectedAt: integer("connected_at").notNull(),
  tokenRefreshedAt: integer("token_refreshed_at").notNull(),
});

export const authAccounts = sqliteTable("auth_accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const authSessions = sqliteTable("auth_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, (table) => [index("auth_sessions_account_idx").on(table.accountId), index("auth_sessions_expiry_idx").on(table.expiresAt)]);

export const authAttempts = sqliteTable("auth_attempts", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull(),
  windowStartedAt: integer("window_started_at").notNull(),
});

export const strategyPlans = sqliteTable("strategy_plans", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  mode: text("mode").notNull(),
  platform: text("platform").notNull(),
  inputJson: text("input_json").notNull(),
  outputJson: text("output_json").notNull(),
  source: text("source").notNull(),
  revision: integer("revision").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("strategy_plans_account_time_idx").on(table.accountId, table.createdAt)]);

export const strategyPosts = sqliteTable("strategy_posts", {
  id: text("id").primaryKey(),
  planId: text("plan_id").notNull().references(() => strategyPlans.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  url: text("url").notNull(),
  platform: text("platform").notNull(),
  briefIndex: integer("brief_index"),
  publishedAt: integer("published_at"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("strategy_posts_plan_time_idx").on(table.planId, table.createdAt), index("strategy_posts_account_idx").on(table.accountId), uniqueIndex("strategy_posts_plan_url_unique").on(table.planId, table.url)]);

export const strategyMetrics = sqliteTable("strategy_metrics", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull().references(() => strategyPosts.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  views: integer("views"),
  likes: integer("likes"),
  comments: integer("comments"),
  shares: integer("shares"),
  observedAt: integer("observed_at").notNull(),
}, (table) => [index("strategy_metrics_post_time_idx").on(table.postId, table.observedAt)]);

export const strategyActions = sqliteTable("strategy_actions", {
  planId: text("plan_id").notNull().references(() => strategyPlans.id, { onDelete: "cascade" }),
  actionKey: text("action_key").notNull(),
  completedAt: integer("completed_at").notNull(),
}, (table) => [primaryKey({ columns: [table.planId, table.actionKey] })]);

export const strategyVideos = sqliteTable("strategy_videos", {
  id: text("id").primaryKey(),
  planId: text("plan_id").notNull().references(() => strategyPlans.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  videoKey: text("video_key").notNull(),
  videoType: text("video_type").notNull(),
  durationSeconds: integer("duration_seconds").notNull(),
  analysisJson: text("analysis_json").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("strategy_videos_plan_time_idx").on(table.planId, table.createdAt)]);

export const strategyResearchCache = sqliteTable("strategy_research_cache", {
  queryKey: text("query_key").primaryKey(),
  resultsJson: text("results_json").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
});

// One row per scanned post. score = views / creatorMedianViews, so a post is judged against its own creator's normal reach.
export const trendItems = sqliteTable("trend_items", {
  id: text("id").primaryKey(),
  niche: text("niche").notNull(),
  platform: text("platform").notNull(),
  url: text("url").notNull(),
  format: text("format").notNull(),
  note: text("note").notNull(),
  creator: text("creator").notNull(),
  views: integer("views").notNull(),
  creatorMedianViews: integer("creator_median_views").notNull(),
  source: text("source").notNull(),
  publishedAt: integer("published_at"),
  observedAt: integer("observed_at").notNull(),
}, (table) => [index("trend_items_niche_time_idx").on(table.niche, table.observedAt), uniqueIndex("trend_items_niche_url_unique").on(table.niche, table.url)]);

export const monitorSettings = sqliteTable("monitor_settings", {
  accountId: text("account_id").primaryKey().references(() => authAccounts.id, { onDelete: "cascade" }),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  niche: text("niche").notNull(),
  area: text("area").notNull(),
  platform: text("platform").notNull(),
  instagramHandlesJson: text("instagram_handles_json").notNull().default("[]"),
  youtubeChannelsJson: text("youtube_channels_json").notNull().default("[]"),
  tiktokHandlesJson: text("tiktok_handles_json").notNull().default("[]"),
  lastCheckedAt: integer("last_checked_at"),
  tiktokLastCheckedAt: integer("tiktok_last_checked_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const monitorAlerts = sqliteTable("monitor_alerts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  title: text("title").notNull(),
  creator: text("creator").notNull(),
  platform: text("platform").notNull(),
  views: integer("views").notNull(),
  usualViews: integer("usual_views").notNull(),
  score: integer("score").notNull(),
  postedAt: integer("posted_at"),
  observedAt: integer("observed_at").notNull(),
  source: text("source").notNull(),
}, (table) => [uniqueIndex("monitor_alerts_account_url_unique").on(table.accountId, table.url), index("monitor_alerts_account_time_idx").on(table.accountId, table.observedAt)]);

export const monitorOutreach = sqliteTable("monitor_outreach", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  business: text("business").notNull(),
  website: text("website").notNull(),
  draft: text("draft").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("monitor_outreach_account_time_idx").on(table.accountId, table.createdAt)]);

export const creatorDeals = sqliteTable("creator_deals", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  creatorHandle: text("creator_handle").notNull(),
  business: text("business").notNull(),
  website: text("website").notNull(),
  contactEmail: text("contact_email"),
  contactSourceUrl: text("contact_source_url"),
  pitch: text("pitch").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("creator_deals_account_time_idx").on(table.accountId, table.createdAt)]);

export const monitorTiktokVideos = sqliteTable("monitor_tiktok_videos", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  creator: text("creator").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("monitor_tiktok_account_url_unique").on(table.accountId, table.url)]);

export const monitorTiktokReadings = sqliteTable("monitor_tiktok_readings", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  videoId: text("video_id").notNull().references(() => monitorTiktokVideos.id, { onDelete: "cascade" }),
  views: integer("views").notNull(),
  source: text("source").notNull().default("manual"),
  recordedAt: integer("recorded_at").notNull(),
}, (table) => [index("monitor_tiktok_readings_video_time_idx").on(table.videoId, table.recordedAt)]);

export const monitorTiktokDiscoveries = sqliteTable("monitor_tiktok_discoveries", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  handle: text("handle").notNull(),
  videoId: text("video_id").notNull(),
  url: text("url").notNull(),
  caption: text("caption").notNull().default(""),
  views: integer("views"),
  postedAt: integer("posted_at"),
  firstSeenAt: integer("first_seen_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  sampleMedianViews: integer("sample_median_views"),
}, (table) => [
  uniqueIndex("monitor_tiktok_discoveries_account_video_unique").on(table.accountId, table.videoId),
  index("monitor_tiktok_discoveries_account_seen_idx").on(table.accountId, table.firstSeenAt),
]);

// Public metadata and sampled-frame notes from on-demand TikTok profile scans.
export const publicTiktokScans = sqliteTable("public_tiktok_scans", {
  handle: text("handle").primaryKey(),
  requestedAt: integer("requested_at").notNull(),
  scannedAt: integer("scanned_at"),
  status: text("status").notNull().default("queued"),
  postCount: integer("post_count").notNull().default(0),
  listingFinished: integer("listing_finished").notNull().default(0),
  nextBatchIndex: integer("next_batch_index").notNull().default(0),
}, (table) => [index("public_tiktok_scans_queue_idx").on(table.status, table.requestedAt)]);

export const publicTiktokPosts = sqliteTable("public_tiktok_posts", {
  handle: text("handle").notNull().references(() => publicTiktokScans.handle, { onDelete: "cascade" }),
  videoId: text("video_id").notNull(),
  caption: text("caption").notNull().default(""),
  views: integer("views"),
  postedAt: integer("posted_at"),
  observedAt: integer("observed_at").notNull(),
  analysisStatus: text("analysis_status").notNull().default("pending"),
  mediaKind: text("media_kind"),
  analysisJson: text("analysis_json"),
  analyzedAt: integer("analyzed_at"),
  analysisAttempts: integer("analysis_attempts").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.handle, table.videoId] }), index("public_tiktok_posts_views_idx").on(table.handle, table.views), index("public_tiktok_posts_analysis_idx").on(table.analysisStatus, table.views)]);

export const preparedVideos = sqliteTable("prepared_videos", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  handle: text("handle").notNull(),
  scanRequestedAt: integer("scan_requested_at").notNull(),
  status: text("status").notNull().default("planning"),
  scriptJson: text("script_json"),
  analysisJson: text("analysis_json"),
  videoKey: text("video_key"),
  mediaSource: text("media_source"),
  sourceVideoIdsJson: text("source_video_ids_json"),
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [uniqueIndex("prepared_videos_session_scan_idx").on(table.sessionId, table.handle, table.scanRequestedAt), index("prepared_videos_queue_idx").on(table.status, table.updatedAt)]);

// Ordered, consented observations from a participant's own native feed.
// They are self-reported, never platform telemetry or a representative sample.
export const scoutSessions = sqliteTable("scout_sessions", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  platform: text("platform").notNull(),
  surface: text("surface").notNull(),
  interest: text("interest").notNull().default(""),
  source: text("source").notNull().default("participant_reported"),
  consentVersion: text("consent_version").notNull(),
  startedAt: integer("started_at").notNull(),
  completedAt: integer("completed_at").notNull(),
}, (table) => [index("scout_sessions_owner_idx").on(table.sessionId, table.completedAt)]);

export const scoutImpressions = sqliteTable("scout_impressions", {
  id: text("id").primaryKey(),
  scoutSessionId: text("scout_session_id").notNull().references(() => scoutSessions.id, { onDelete: "cascade" }),
  ordinal: integer("ordinal").notNull(),
  note: text("note").notNull(),
  publicUrl: text("public_url"),
  dwellBucket: text("dwell_bucket").notNull(),
  skipped: integer("skipped").notNull(),
  observedAt: integer("observed_at").notNull(),
  source: text("source").notNull().default("participant_reported"),
}, (table) => [uniqueIndex("scout_impressions_order_unique").on(table.scoutSessionId, table.ordinal), index("scout_impressions_session_idx").on(table.scoutSessionId, table.ordinal)]);

// A creator's proof card: their usual views vs their best breakout, from public reels or numbers they typed.
export const proofCards = sqliteTable("proof_cards", {
  id: text("id").primaryKey(),
  handle: text("handle").notNull(),
  source: text("source").notNull(),
  reelsCount: integer("reels_count").notNull(),
  usualViews: integer("usual_views").notNull(),
  bestViews: integer("best_views").notNull(),
  bestUrl: text("best_url").notNull(),
  bestHook: text("best_hook").notNull(),
  // Median (likes + comments) per 1,000 views across the reels read; null when the creator typed their numbers.
  engagementPerThousand: integer("engagement_per_thousand"),
  accountId: text("account_id"),
  claimTokenHash: text("claim_token_hash"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("proof_cards_handle_time_idx").on(table.handle, table.createdAt)]);

export const pitches = sqliteTable("pitches", {
  id: text("id").primaryKey(),
  proofId: text("proof_id").notNull().references(() => proofCards.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  brand: text("brand").notNull(),
  message: text("message").notNull(),
  followUp: text("follow_up").notNull(),
  source: text("source").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("pitches_account_time_idx").on(table.accountId, table.createdAt)]);

// Brands that want to run a paid challenge: the letters of intent.
export const brandInterest = sqliteTable("brand_interest", {
  id: text("id").primaryKey(),
  company: text("company").notNull(),
  email: text("email").notNull(),
  niche: text("niche").notNull(),
  budget: text("budget").notNull(),
  note: text("note").notNull(),
  createdAt: integer("created_at").notNull(),
});

// A local business's creator campaign. Money never passes through ABG: the business pays creators directly from the report.
export const campaigns = sqliteTable("campaigns", {
  id: text("id").primaryKey(),
  business: text("business").notNull(),
  area: text("area").notNull(),
  brief: text("brief").notNull(),
  offer: text("offer").notNull(),
  code: text("code").notNull(),
  ratePence: integer("rate_pence").notNull(),
  budgetPence: integer("budget_pence").notNull(),
  contactEmail: text("contact_email").notNull(),
  ownerKeyHash: text("owner_key_hash").notNull(),
  redemptions: integer("redemptions").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const campaignEntries = sqliteTable("campaign_entries", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  handle: text("handle").notNull(),
  postUrl: text("post_url").notNull(),
  views: integer("views"),
  viewsSource: text("views_source").notNull(),
  checkedAt: integer("checked_at"),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("campaign_entries_post_unique").on(table.campaignId, table.postUrl), index("campaign_entries_campaign_idx").on(table.campaignId, table.createdAt)]);

// Creators apply with their proof card; the business swipes to approve or pass. Only approved creators submit posts.
export const campaignApplications = sqliteTable("campaign_applications", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  proofId: text("proof_id").notNull().references(() => proofCards.id, { onDelete: "cascade" }),
  handle: text("handle").notNull(),
  status: text("status").notNull(),
  createdAt: integer("created_at").notNull(),
  decidedAt: integer("decided_at"),
  agreedRatePence: integer("agreed_rate_pence"),
}, (table) => [uniqueIndex("campaign_applications_unique").on(table.campaignId, table.accountId), index("campaign_applications_status_idx").on(table.campaignId, table.status)]);

// The business records payments made directly to creators. ABG does not process or verify these transfers.
export const campaignPayments = sqliteTable("campaign_payments", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  applicationId: text("application_id").notNull().references(() => campaignApplications.id, { onDelete: "cascade" }),
  requestId: text("request_id").notNull(),
  amountPence: integer("amount_pence").notNull(),
  reference: text("reference"),
  source: text("source").notNull().default("business_reported"),
  recordedAt: integer("recorded_at").notNull(),
}, (table) => [uniqueIndex("campaign_payments_request_unique").on(table.campaignId, table.requestId), index("campaign_payments_campaign_time_idx").on(table.campaignId, table.recordedAt), index("campaign_payments_application_idx").on(table.applicationId)]);

export const billingCustomers = sqliteTable("billing_customers", {
  accountId: text("account_id").primaryKey().references(() => authAccounts.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  createdAt: integer("created_at").notNull(),
});

export const billingCustomerModes = sqliteTable("billing_customer_modes", {
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  livemode: integer("livemode").notNull(),
  stripeCustomerId: text("stripe_customer_id").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [primaryKey({ columns: [table.accountId, table.livemode] }), uniqueIndex("billing_customer_modes_customer_unique").on(table.stripeCustomerId, table.livemode)]);

export const billingSubscriptions = sqliteTable("billing_subscriptions", {
  stripeSubscriptionId: text("stripe_subscription_id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull(),
  status: text("status").notNull(),
  priceId: text("price_id").notNull(),
  livemode: integer("livemode"),
  cancelAtPeriodEnd: integer("cancel_at_period_end").notNull().default(0),
  lastEventCreated: integer("last_event_created").notNull(),
  lastEventId: text("last_event_id").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("billing_subscriptions_account_idx").on(table.accountId, table.status)]);

export const billingCheckoutSessions = sqliteTable("billing_checkout_sessions", {
  sessionId: text("session_id").primaryKey(),
  accountId: text("account_id").notNull().references(() => authAccounts.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull(),
  checkoutUrl: text("checkout_url").notNull(),
  livemode: integer("livemode"),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("billing_checkout_sessions_account_idx").on(table.accountId, table.expiresAt)]);

export const billingCheckoutLocks = sqliteTable("billing_checkout_locks", {
  accountId: text("account_id").primaryKey().references(() => authAccounts.id, { onDelete: "cascade" }),
  requestId: text("request_id").notNull(),
  startedAt: integer("started_at").notNull(),
});

// One growth-agent run per handle: everything it found, cached so re-opening the report costs no scraper credit.
export const agentScans = sqliteTable("agent_scans", {
  id: text("id").primaryKey(),
  handle: text("handle").notNull(),
  resultJson: text("result_json").notNull(),
  proofId: text("proof_id"),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("agent_scans_handle_time_idx").on(table.handle, table.createdAt)]);
