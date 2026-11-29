CREATE TABLE `account_history` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text,
	`kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`entity_id` text,
	`contact_id` text,
	`related_contact_id` text,
	`to_address` text,
	`name_key` text,
	`thread_id` text,
	`mailbox_id` text,
	`detail` text,
	`before_value` text,
	`after_value` text,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL,
	`dedupe_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_history_workspace_dedupe` ON `account_history` (`workspace_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `account_history_workspace_company` ON `account_history` (`workspace_id`,`company_id`,`changed_at`);