ALTER TABLE `duels` ADD `parent_id` text;--> statement-breakpoint
CREATE INDEX `duels_parent_idx` ON `duels` (`parent_id`);