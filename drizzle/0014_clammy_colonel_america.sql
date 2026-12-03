CREATE TABLE `plan_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `plan_events_time_session_idx` ON `plan_events` (`created_at`,`session_id`);