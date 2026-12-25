CREATE TABLE `task_alerts` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`kind` text NOT NULL,
	`told_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_alerts_workspace_kind` ON `task_alerts` (`workspace_id`,`kind`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `rewrite` text;--> statement-breakpoint
CREATE INDEX `tasks_open_age` ON `tasks` (`workspace_id`,`created_at`) WHERE status = 'open';--> statement-breakpoint
UPDATE `settings` SET `value` = json_set(`value`, '$.replies', json('true'), '$.research', json('true')), `version` = `version` + 1 WHERE `section` = 'agent_work';