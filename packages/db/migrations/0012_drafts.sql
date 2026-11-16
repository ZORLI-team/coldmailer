CREATE TABLE `draft_versions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`draft_id` text NOT NULL,
	`version` integer NOT NULL,
	`attempt` integer NOT NULL,
	`status` text NOT NULL,
	`body` text NOT NULL,
	`details` text NOT NULL,
	`failed_checks` text NOT NULL,
	`trims` text NOT NULL,
	`instruction` text,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`requested_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `draft_versions_workspace_draft_version` ON `draft_versions` (`workspace_id`,`draft_id`,`version`);--> statement-breakpoint
CREATE TABLE `drafts` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`message_id` text NOT NULL,
	`basis_at` integer NOT NULL,
	`contact_id` text,
	`company_id` text,
	`intent` text NOT NULL,
	`reply_mode` text NOT NULL,
	`status` text NOT NULL,
	`status_reason` text,
	`version` integer NOT NULL,
	`failed_checks` text NOT NULL,
	`outdated_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drafts_workspace_message` ON `drafts` (`workspace_id`,`message_id`);--> statement-breakpoint
CREATE INDEX `drafts_workspace_thread` ON `drafts` (`workspace_id`,`thread_id`,`status`);--> statement-breakpoint
CREATE INDEX `drafts_workspace_status` ON `drafts` (`workspace_id`,`status`,`updated_at`);