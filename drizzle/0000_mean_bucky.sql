CREATE TABLE `creators` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`niche` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `duels` (
	`id` text PRIMARY KEY NOT NULL,
	`creator_a_id` text NOT NULL,
	`creator_b_id` text,
	`prompt` text NOT NULL,
	`hook_a` text NOT NULL,
	`hook_b` text,
	`video_a_key` text NOT NULL,
	`video_b_key` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`creator_a_id`) REFERENCES `creators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creator_b_id`) REFERENCES `creators`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pilot_interest` (
	`email` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `votes` (
	`duel_id` text NOT NULL,
	`session_id` text NOT NULL,
	`phase` integer NOT NULL,
	`choice` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`duel_id`, `session_id`, `phase`),
	FOREIGN KEY (`duel_id`) REFERENCES `duels`(`id`) ON UPDATE no action ON DELETE no action
);
