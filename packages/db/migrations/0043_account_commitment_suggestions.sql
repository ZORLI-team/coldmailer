CREATE TABLE `account_commitment_suggestions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`value` text,
	`contact_id` text,
	`to_address` text,
	`said_at` integer NOT NULL,
	`thread_id` text,
	`message_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`origin` text NOT NULL,
	`prompt_version` text,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`commitment_id` text,
	`dedupe_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_commitment_suggestions_workspace_dedupe` ON `account_commitment_suggestions` (`workspace_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `account_commitment_suggestions_workspace_company` ON `account_commitment_suggestions` (`workspace_id`,`company_id`,`status`);