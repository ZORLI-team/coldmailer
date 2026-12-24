ALTER TABLE `persona_versions` ADD `must_haves` text;--> statement-breakpoint
ALTER TABLE `research_briefs` ADD `handed_over` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `run_id` text;--> statement-breakpoint
CREATE INDEX `tasks_run` ON `tasks` (`workspace_id`,`run_id`);