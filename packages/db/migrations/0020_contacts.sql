CREATE TABLE `contact_emails` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`address` text NOT NULL,
	`contact_id` text NOT NULL,
	`company_id` text NOT NULL,
	`domain` text NOT NULL,
	`source` text NOT NULL,
	`source_detail` text,
	`pattern` text,
	`status` text NOT NULL,
	`reason` text NOT NULL,
	`checks` text NOT NULL,
	`found_at` integer NOT NULL,
	`checked_at` integer NOT NULL,
	`run_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contact_emails_workspace_address` ON `contact_emails` (`workspace_id`,`address`);--> statement-breakpoint
CREATE INDEX `contact_emails_workspace_company` ON `contact_emails` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `contact_emails_workspace_checked` ON `contact_emails` (`workspace_id`,`checked_at`);