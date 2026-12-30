DROP INDEX `wins_workspace_subject_goal_win`;--> statement-breakpoint
ALTER TABLE `wins` ADD `occurrence` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `wins_workspace_subject_goal_win_occurrence` ON `wins` (`workspace_id`,`subject_id`,`goal`,`win`,`occurrence`);