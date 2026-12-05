-- Legacy subscriptions remain unclassified until verified directly with Stripe.
-- A test purchase must never unlock a live subscription.
ALTER TABLE billing_subscriptions ADD COLUMN livemode integer;
--> statement-breakpoint
ALTER TABLE billing_checkout_sessions ADD COLUMN livemode integer;
--> statement-breakpoint
CREATE TABLE billing_customer_modes (
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  livemode integer NOT NULL CHECK (livemode IN (0, 1)),
  stripe_customer_id text NOT NULL,
  created_at integer NOT NULL,
  PRIMARY KEY (account_id, livemode)
);
--> statement-breakpoint
CREATE UNIQUE INDEX billing_customer_modes_customer_unique ON billing_customer_modes (stripe_customer_id, livemode);
--> statement-breakpoint
UPDATE billing_checkout_sessions SET livemode = 0 WHERE substr(session_id, 1, 8) = 'cs_test_';
--> statement-breakpoint
UPDATE billing_checkout_sessions SET livemode = 1 WHERE substr(session_id, 1, 8) = 'cs_live_';
--> statement-breakpoint
INSERT INTO billing_customer_modes (account_id, livemode, stripe_customer_id, created_at)
SELECT sessions.account_id, sessions.livemode, customers.stripe_customer_id, customers.created_at
FROM billing_checkout_sessions AS sessions
JOIN billing_customers AS customers ON customers.account_id = sessions.account_id
  AND customers.stripe_customer_id = sessions.stripe_customer_id
WHERE sessions.livemode IN (0, 1)
GROUP BY sessions.account_id, sessions.livemode, customers.stripe_customer_id, customers.created_at;
