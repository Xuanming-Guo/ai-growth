CREATE TABLE `monitor_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`creator` text NOT NULL,
	`platform` text NOT NULL,
	`views` integer NOT NULL,
	`usual_views` integer NOT NULL,
	`score` integer NOT NULL,
	`posted_at` integer,
	`observed_at` integer NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monitor_alerts_account_url_unique` ON `monitor_alerts` (`account_id`,`url`);--> statement-breakpoint
CREATE INDEX `monitor_alerts_account_time_idx` ON `monitor_alerts` (`account_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `monitor_outreach` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`business` text NOT NULL,
	`website` text NOT NULL,
	`draft` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_outreach_account_time_idx` ON `monitor_outreach` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `monitor_settings` (
	`account_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`niche` text NOT NULL,
	`area` text NOT NULL,
	`platform` text NOT NULL,
	`instagram_handles_json` text DEFAULT '[]' NOT NULL,
	`youtube_channels_json` text DEFAULT '[]' NOT NULL,
	`last_checked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `trend_items` ADD `published_at` integer;