CREATE TABLE public_tiktok_scans (
  handle text PRIMARY KEY NOT NULL,
  requested_at integer NOT NULL,
  scanned_at integer,
  status text NOT NULL DEFAULT 'queued',
  post_count integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE public_tiktok_posts (
  handle text NOT NULL REFERENCES public_tiktok_scans(handle) ON DELETE CASCADE,
  video_id text NOT NULL,
  caption text NOT NULL DEFAULT '',
  views integer,
  posted_at integer,
  observed_at integer NOT NULL,
  PRIMARY KEY (handle, video_id)
);
--> statement-breakpoint
CREATE INDEX public_tiktok_scans_queue_idx ON public_tiktok_scans (status, requested_at);
--> statement-breakpoint
CREATE INDEX public_tiktok_posts_views_idx ON public_tiktok_posts (handle, views DESC);
