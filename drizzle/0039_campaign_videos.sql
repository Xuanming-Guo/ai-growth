CREATE TABLE campaign_videos (
  campaign_id text NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  video_id text NOT NULL REFERENCES prepared_videos(id) ON DELETE CASCADE,
  source_handle text NOT NULL,
  created_at integer NOT NULL,
  PRIMARY KEY (campaign_id, account_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX campaign_videos_video_idx ON campaign_videos (video_id);
