CREATE TABLE `instagram_connections` (
	`session_id` text PRIMARY KEY NOT NULL,
	`instagram_user_id` text NOT NULL,
	`username` text NOT NULL,
	`token_cipher` text NOT NULL,
	`token_expires_at` integer NOT NULL,
	`connected_at` integer NOT NULL,
	`token_refreshed_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `projects` ADD `verified_views` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `meta_media_id` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `meta_insights_json` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `meta_synced_at` integer;