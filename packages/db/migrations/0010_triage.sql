CREATE TABLE `triage_results` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`message_id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`status` text NOT NULL,
	`intent` text,
	`confidence` real,
	`source` text,
	`review_reason` text,
	`summary` text,
	`details` text,
	`actions` text NOT NULL,
	`prompt_version` text
);
--> statement-breakpoint
CREATE INDEX `triage_results_workspace_thread` ON `triage_results` (`workspace_id`,`thread_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `triage_results_workspace_status` ON `triage_results` (`workspace_id`,`status`,`created_at`);