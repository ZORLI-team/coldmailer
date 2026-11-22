CREATE TABLE `mailbox_syncs` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`mailbox_id` text PRIMARY KEY NOT NULL,
	`cursor` text NOT NULL,
	`last_read_at` integer NOT NULL,
	`last_resync_at` integer,
	`watch_expires_at` integer,
	`watch_renew_at` integer
);
--> statement-breakpoint
CREATE INDEX `mailbox_syncs_workspace` ON `mailbox_syncs` (`workspace_id`,`mailbox_id`);--> statement-breakpoint
CREATE TABLE `thread_participants` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`thread_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`address` text NOT NULL,
	`role` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_participants_workspace_thread_address` ON `thread_participants` (`workspace_id`,`thread_id`,`address`);--> statement-breakpoint
CREATE INDEX `thread_participants_workspace_address` ON `thread_participants` (`workspace_id`,`address`);--> statement-breakpoint
CREATE TABLE `threads` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`origin_message_id` text NOT NULL,
	`started_by` text NOT NULL,
	`subject` text NOT NULL,
	`subject_key` text NOT NULL,
	`provider_thread_id` text,
	`contact_id` text,
	`company_id` text,
	`last_message_at` integer NOT NULL,
	`last_inbound_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `threads_workspace_origin` ON `threads` (`workspace_id`,`origin_message_id`);--> statement-breakpoint
CREATE INDEX `threads_workspace_mailbox_provider_thread` ON `threads` (`workspace_id`,`mailbox_id`,`provider_thread_id`);--> statement-breakpoint
CREATE INDEX `threads_workspace_mailbox_subject` ON `threads` (`workspace_id`,`mailbox_id`,`subject_key`);--> statement-breakpoint
CREATE INDEX `threads_workspace_mailbox_last_message` ON `threads` (`workspace_id`,`mailbox_id`,`last_message_at`);