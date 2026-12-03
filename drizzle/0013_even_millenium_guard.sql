ALTER TABLE `projects` ADD `experiment_parent_id` text;--> statement-breakpoint
CREATE INDEX `projects_experiment_parent_idx` ON `projects` (`experiment_parent_id`);