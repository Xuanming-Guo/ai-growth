CREATE TABLE `campaign_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`account_id` text NOT NULL,
	`handle` text NOT NULL,
	`post_url` text NOT NULL,
	`views` integer,
	`views_source` text NOT NULL,
	`checked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `campaign_entries_post_unique` ON `campaign_entries` (`campaign_id`,`post_url`);--> statement-breakpoint
CREATE INDEX `campaign_entries_campaign_idx` ON `campaign_entries` (`campaign_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`business` text NOT NULL,
	`area` text NOT NULL,
	`brief` text NOT NULL,
	`offer` text NOT NULL,
	`code` text NOT NULL,
	`rate_pence` integer NOT NULL,
	`budget_pence` integer NOT NULL,
	`contact_email` text NOT NULL,
	`owner_key_hash` text NOT NULL,
	`redemptions` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
