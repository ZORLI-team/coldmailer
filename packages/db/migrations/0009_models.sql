CREATE TABLE `model_profiles` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`slot` text NOT NULL,
	`level` text NOT NULL,
	`scope_id` text,
	`task` text,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`capabilities` text NOT NULL,
	`key_source` text NOT NULL,
	`temperature` real,
	`max_tokens` integer,
	`pricing` text,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `model_profiles_workspace_slot` ON `model_profiles` (`workspace_id`,`slot`);--> statement-breakpoint
CREATE UNIQUE INDEX `model_profiles_instance_slot` ON `model_profiles` (`slot`) WHERE "model_profiles"."workspace_id" is null;--> statement-breakpoint
CREATE TABLE `model_spend` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`period` text NOT NULL,
	`task` text NOT NULL,
	`calls` integer NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`cost_micros` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `model_spend_workspace_period_task` ON `model_spend` (`workspace_id`,`period`,`task`);--> statement-breakpoint
CREATE TABLE `model_usage` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task` text NOT NULL,
	`level` text NOT NULL,
	`slot` text,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`key_source` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`latency_ms` integer NOT NULL,
	`cost_micros` integer NOT NULL,
	`prompt_version` text NOT NULL,
	`outcome` text NOT NULL,
	`error_code` text,
	`actor` text,
	`correlation_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `model_usage_workspace_created` ON `model_usage` (`workspace_id`,`created_at`);