ALTER TABLE `projects` ADD `referred_by_project_id` text;--> statement-breakpoint
CREATE INDEX `projects_referrer_idx` ON `projects` (`referred_by_project_id`);