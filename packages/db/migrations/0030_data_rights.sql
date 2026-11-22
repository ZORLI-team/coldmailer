CREATE TABLE `data_exports` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`requested_by` text NOT NULL,
	`object_key` text,
	`tables` integer,
	`rows` integer,
	`bytes` integer,
	`failure_code` text,
	`completed_at` integer
);
--> statement-breakpoint
CREATE INDEX `data_exports_workspace_created` ON `data_exports` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `persona_agent_conversations` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`user_id` text NOT NULL,
	`persona_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `persona_agent_conversations_workspace_user_key` ON `persona_agent_conversations` (`workspace_id`,`user_id`,`persona_key`);