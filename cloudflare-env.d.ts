declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    PAYMENT_LINK_URL?: string;
    ANTHROPIC_API_KEY?: string;
    ANTHROPIC_MODEL?: string;
    ANTHROPIC_WORKSPACE_ID?: string;
    OPENAI_TRANSCRIPTION_API_KEY?: string;
    INSTAGRAM_APP_ID?: string;
    INSTAGRAM_APP_SECRET?: string;
    INSTAGRAM_REDIRECT_URI?: string;
    YOUTUBE_API_KEY?: string;
    SCAN_ADMIN_TOKEN?: string;
    APIFY_TOKEN?: string;
    APIFY_REELS_ACTOR?: string;
    APIFY_IG_PROFILE_ACTOR?: string;
    APIFY_TIKTOK_ACTOR?: string;
    APIFY_IG_HASHTAG_ACTOR?: string;
    APIFY_MOCK?: string;
    WAITLIST_CLEANUP_TARGETS?: string;
  }
}
