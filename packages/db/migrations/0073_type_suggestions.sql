ALTER TABLE `tasks` ADD `about_type_id` text;--> statement-breakpoint
CREATE INDEX `tasks_type_finished` ON `tasks` (`workspace_id`,`type_id`,`finished_at`);