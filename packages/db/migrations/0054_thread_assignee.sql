ALTER TABLE `inbox_threads` ADD `assigned_to` text;--> statement-breakpoint
CREATE INDEX `inbox_threads_workspace_assignee` ON `inbox_threads` (`workspace_id`,`assigned_to`,`last_activity_at`);--> statement-breakpoint
ALTER TABLE `threads` ADD `assigned_to` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `assigned_at` integer;