ALTER TABLE public_tiktok_scans ADD COLUMN listing_finished integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE public_tiktok_scans ADD COLUMN next_batch_index integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE public_tiktok_posts ADD COLUMN analysis_status text NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE public_tiktok_posts ADD COLUMN media_kind text;
--> statement-breakpoint
ALTER TABLE public_tiktok_posts ADD COLUMN analysis_json text;
--> statement-breakpoint
ALTER TABLE public_tiktok_posts ADD COLUMN analyzed_at integer;
--> statement-breakpoint
ALTER TABLE public_tiktok_posts ADD COLUMN analysis_attempts integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX public_tiktok_posts_analysis_idx ON public_tiktok_posts (analysis_status, views DESC);
