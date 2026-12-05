CREATE TABLE scout_sessions (
  id text PRIMARY KEY NOT NULL,
  session_id text NOT NULL,
  platform text NOT NULL,
  surface text NOT NULL,
  interest text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'participant_reported',
  consent_version text NOT NULL,
  started_at integer NOT NULL,
  completed_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX scout_sessions_owner_idx ON scout_sessions (session_id, completed_at);
--> statement-breakpoint
CREATE TABLE scout_impressions (
  id text PRIMARY KEY NOT NULL,
  scout_session_id text NOT NULL REFERENCES scout_sessions(id) ON DELETE CASCADE,
  ordinal integer NOT NULL,
  note text NOT NULL,
  public_url text,
  dwell_bucket text NOT NULL,
  skipped integer NOT NULL,
  observed_at integer NOT NULL,
  source text NOT NULL DEFAULT 'participant_reported'
);
--> statement-breakpoint
CREATE UNIQUE INDEX scout_impressions_order_unique ON scout_impressions (scout_session_id, ordinal);
--> statement-breakpoint
CREATE INDEX scout_impressions_session_idx ON scout_impressions (scout_session_id, ordinal);
