CREATE TABLE `account_introductions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`introduced_by` text NOT NULL,
	`thread_id` text,
	`message_id` text,
	`mailbox_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_introductions_workspace_name` ON `account_introductions` (`workspace_id`,`company_id`,`name_key`,`introduced_by`);