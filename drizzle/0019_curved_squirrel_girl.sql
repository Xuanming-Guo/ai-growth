CREATE TABLE `strategy_actions` (
	`plan_id` text NOT NULL,
	`action_key` text NOT NULL,
	`completed_at` integer NOT NULL,
	PRIMARY KEY(`plan_id`, `action_key`),
	FOREIGN KEY (`plan_id`) REFERENCES `strategy_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `strategy_metrics` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`account_id` text NOT NULL,
	`source` text NOT NULL,
	`views` integer,
	`likes` integer,
	`comments` integer,
	`shares` integer,
	`observed_at` integer NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `strategy_posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_metrics_post_time_idx` ON `strategy_metrics` (`post_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `strategy_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`mode` text NOT NULL,
	`platform` text NOT NULL,
	`input_json` text NOT NULL,
	`output_json` text NOT NULL,
	`source` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_plans_account_time_idx` ON `strategy_plans` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `strategy_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`url` text NOT NULL,
	`platform` text NOT NULL,
	`brief_index` integer,
	`published_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `strategy_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_posts_plan_time_idx` ON `strategy_posts` (`plan_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `strategy_posts_account_idx` ON `strategy_posts` (`account_id`);--> statement-breakpoint
CREATE TABLE `strategy_research_cache` (
	`query_key` text PRIMARY KEY NOT NULL,
	`results_json` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `strategy_videos` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`video_key` text NOT NULL,
	`video_type` text NOT NULL,
	`duration_seconds` integer NOT NULL,
	`analysis_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `strategy_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strategy_videos_plan_time_idx` ON `strategy_videos` (`plan_id`,`created_at`);