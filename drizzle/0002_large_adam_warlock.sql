CREATE TABLE `coach_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`action` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_requests_session_time_idx` ON `coach_requests` (`session_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `coach_requests_time_idx` ON `coach_requests` (`created_at`);