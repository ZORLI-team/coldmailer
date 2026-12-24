ALTER TABLE `tasks` ADD `message_id` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `tell_late` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `tasks_thread` ON `tasks` (`workspace_id`,`thread_id`);