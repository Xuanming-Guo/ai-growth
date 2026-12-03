CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`goal` text NOT NULL,
	`title` text NOT NULL,
	`caption` text NOT NULL,
	`storyboard_json` text NOT NULL,
	`edit_json` text NOT NULL,
	`video_key` text NOT NULL,
	`video_type` text NOT NULL,
	`instagram_url` text,
	`reported_views` integer,
	`metric_source` text DEFAULT 'none' NOT NULL,
	`metric_updated_at` integer,
	`analysis_json` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `projects_session_idx` ON `projects` (`session_id`);--> statement-breakpoint
CREATE INDEX `projects_public_idx` ON `projects` (`instagram_url`,`reported_views`);