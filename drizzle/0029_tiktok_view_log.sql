CREATE TABLE `monitor_tiktok_videos` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`url` text NOT NULL,
	`creator` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monitor_tiktok_account_url_unique` ON `monitor_tiktok_videos` (`account_id`,`url`);
--> statement-breakpoint
CREATE TABLE `monitor_tiktok_readings` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`video_id` text NOT NULL,
	`views` integer NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`video_id`) REFERENCES `monitor_tiktok_videos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `monitor_tiktok_readings_video_time_idx` ON `monitor_tiktok_readings` (`video_id`,`recorded_at`);
