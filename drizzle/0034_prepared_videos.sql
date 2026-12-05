CREATE TABLE prepared_videos (
  id text PRIMARY KEY NOT NULL,
  session_id text NOT NULL,
  handle text NOT NULL,
  scan_requested_at integer NOT NULL,
  status text NOT NULL DEFAULT 'planning',
  script_json text,
  analysis_json text,
  video_key text,
  media_source text,
  source_video_ids_json text,
  attempts integer NOT NULL DEFAULT 0,
  error text,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX prepared_videos_session_scan_idx ON prepared_videos (session_id, handle, scan_requested_at);
--> statement-breakpoint
CREATE INDEX prepared_videos_queue_idx ON prepared_videos (status, updated_at);
