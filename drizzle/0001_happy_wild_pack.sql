CREATE INDEX `creators_session_idx` ON `creators` (`session_id`);--> statement-breakpoint
CREATE INDEX `duels_creator_a_idx` ON `duels` (`creator_a_id`);--> statement-breakpoint
CREATE INDEX `votes_duel_phase_idx` ON `votes` (`duel_id`,`phase`);