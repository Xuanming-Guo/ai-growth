CREATE TABLE `agent_scans` (
	`id` text PRIMARY KEY NOT NULL,
	`handle` text NOT NULL,
	`result_json` text NOT NULL,
	`proof_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_scans_handle_time_idx` ON `agent_scans` (`handle`,`created_at`);