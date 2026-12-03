CREATE TABLE `project_metrics` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`source` text NOT NULL,
	`views` integer NOT NULL,
	`shares` integer,
	`observed_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_metrics_project_time_idx` ON `project_metrics` (`project_id`,`observed_at`);