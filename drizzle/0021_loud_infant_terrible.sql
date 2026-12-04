CREATE TABLE `trend_items` (
	`id` text PRIMARY KEY NOT NULL,
	`niche` text NOT NULL,
	`platform` text NOT NULL,
	`url` text NOT NULL,
	`format` text NOT NULL,
	`note` text NOT NULL,
	`creator` text NOT NULL,
	`views` integer NOT NULL,
	`creator_median_views` integer NOT NULL,
	`source` text NOT NULL,
	`observed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trend_items_niche_time_idx` ON `trend_items` (`niche`,`observed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `trend_items_niche_url_unique` ON `trend_items` (`niche`,`url`);