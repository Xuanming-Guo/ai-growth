CREATE TABLE `brand_interest` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`email` text NOT NULL,
	`niche` text NOT NULL,
	`budget` text NOT NULL,
	`note` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pitches` (
	`id` text PRIMARY KEY NOT NULL,
	`proof_id` text NOT NULL,
	`account_id` text NOT NULL,
	`brand` text NOT NULL,
	`message` text NOT NULL,
	`follow_up` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`proof_id`) REFERENCES `proof_cards`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pitches_account_time_idx` ON `pitches` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `proof_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`handle` text NOT NULL,
	`source` text NOT NULL,
	`reels_count` integer NOT NULL,
	`usual_views` integer NOT NULL,
	`best_views` integer NOT NULL,
	`best_url` text NOT NULL,
	`best_hook` text NOT NULL,
	`account_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `proof_cards_handle_time_idx` ON `proof_cards` (`handle`,`created_at`);