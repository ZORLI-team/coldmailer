CREATE TABLE `webhook_log_expiry` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`log_workspace_id` text PRIMARY KEY NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `webhook_log_expiry_workspace_due` ON `webhook_log_expiry` (`workspace_id`,`due_at`);--> statement-breakpoint
CREATE INDEX `webhook_deliveries_workspace_created` ON `webhook_deliveries` (`workspace_id`,`created_at`);--> statement-breakpoint
INSERT INTO `webhook_log_expiry` (`workspace_id`, `created_at`, `updated_at`, `log_workspace_id`, `due_at`) SELECT NULL, MIN(`created_at`), MIN(`created_at`), `workspace_id`, MIN(`created_at`) FROM `webhook_deliveries` WHERE `workspace_id` IS NOT NULL GROUP BY `workspace_id`;
