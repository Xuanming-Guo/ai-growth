CREATE TABLE `export_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `export_events_time_session_idx` ON `export_events` (`created_at`,`session_id`);