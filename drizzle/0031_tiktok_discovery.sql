ALTER TABLE monitor_settings ADD COLUMN tiktok_handles_json text NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE monitor_settings ADD COLUMN tiktok_last_checked_at integer;
--> statement-breakpoint
CREATE TABLE monitor_tiktok_discoveries (
  id text PRIMARY KEY NOT NULL,
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  handle text NOT NULL,
  video_id text NOT NULL,
  url text NOT NULL,
  caption text NOT NULL DEFAULT '',
  views integer,
  posted_at integer,
  first_seen_at integer NOT NULL,
  last_seen_at integer NOT NULL,
  sample_median_views integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX monitor_tiktok_discoveries_account_video_unique ON monitor_tiktok_discoveries (account_id, video_id);
--> statement-breakpoint
CREATE INDEX monitor_tiktok_discoveries_account_seen_idx ON monitor_tiktok_discoveries (account_id, first_seen_at);
