CREATE TABLE creator_deals (
  id text PRIMARY KEY NOT NULL,
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('tiktok', 'instagram')),
  creator_handle text NOT NULL,
  business text NOT NULL,
  website text NOT NULL,
  contact_email text,
  contact_source_url text,
  pitch text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'replied', 'agreed', 'paid', 'closed')),
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX creator_deals_account_time_idx ON creator_deals (account_id, created_at);
