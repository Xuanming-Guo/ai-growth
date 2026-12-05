CREATE TABLE billing_customers (
  account_id text PRIMARY KEY NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  stripe_customer_id text NOT NULL UNIQUE,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE billing_subscriptions (
  stripe_subscription_id text PRIMARY KEY NOT NULL,
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  stripe_customer_id text NOT NULL,
  status text NOT NULL,
  price_id text NOT NULL,
  cancel_at_period_end integer NOT NULL DEFAULT 0,
  last_event_created integer NOT NULL,
  last_event_id text NOT NULL,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX billing_subscriptions_account_idx ON billing_subscriptions (account_id, status);
--> statement-breakpoint
CREATE TABLE billing_checkout_sessions (
  session_id text PRIMARY KEY NOT NULL,
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  stripe_customer_id text NOT NULL,
  checkout_url text NOT NULL,
  expires_at integer NOT NULL,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX billing_checkout_sessions_account_idx ON billing_checkout_sessions (account_id, expires_at);
--> statement-breakpoint
CREATE TABLE billing_checkout_locks (
  account_id text PRIMARY KEY NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  started_at integer NOT NULL
);
