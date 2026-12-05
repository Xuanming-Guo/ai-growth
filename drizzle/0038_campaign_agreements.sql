ALTER TABLE campaign_applications ADD COLUMN agreed_rate_pence integer;
--> statement-breakpoint
CREATE TABLE campaign_payments (
  id text PRIMARY KEY NOT NULL,
  campaign_id text NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  application_id text NOT NULL REFERENCES campaign_applications(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  amount_pence integer NOT NULL CHECK (amount_pence > 0 AND amount_pence <= 1000000),
  reference text,
  source text NOT NULL DEFAULT 'business_reported' CHECK (source = 'business_reported'),
  recorded_at integer NOT NULL,
  UNIQUE (campaign_id, request_id)
);
--> statement-breakpoint
CREATE INDEX campaign_payments_campaign_time_idx ON campaign_payments (campaign_id, recorded_at);
--> statement-breakpoint
CREATE INDEX campaign_payments_application_idx ON campaign_payments (application_id);
