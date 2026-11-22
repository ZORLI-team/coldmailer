CREATE TABLE `research_batches` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`correlation_id` text NOT NULL,
	`status` text NOT NULL,
	`stop_reason` text,
	`items` text NOT NULL,
	`revision` integer NOT NULL,
	`requested_by` text NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `research_batches_workspace_persona_created` ON `research_batches` (`workspace_id`,`persona_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `research_batches_workspace_correlation` ON `research_batches` (`workspace_id`,`correlation_id`);