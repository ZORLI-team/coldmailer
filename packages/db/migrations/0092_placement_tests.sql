CREATE TABLE `placement_checks` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`test_id` text PRIMARY KEY NOT NULL,
	`test_workspace_id` text NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `placement_checks_workspace_due` ON `placement_checks` (`workspace_id`,`due_at`);--> statement-breakpoint
CREATE TABLE `placement_tests` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`rfc_message_id` text NOT NULL,
	`subject` text NOT NULL,
	`started_by` text NOT NULL,
	`sent_at` integer NOT NULL,
	`copies` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `placement_tests_workspace_mailbox_sent` ON `placement_tests` (`workspace_id`,`mailbox_id`,`sent_at`);