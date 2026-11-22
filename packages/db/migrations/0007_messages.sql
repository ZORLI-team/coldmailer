CREATE TABLE `messages` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`direction` text NOT NULL,
	`purpose` text,
	`status` text NOT NULL,
	`idempotency_key` text,
	`attempts` integer NOT NULL,
	`rfc_message_id` text NOT NULL,
	`in_reply_to` text,
	`references` text NOT NULL,
	`provider_message_id` text,
	`provider_thread_id` text,
	`thread_id` text,
	`template_id` text,
	`subject` text NOT NULL,
	`from_address` text NOT NULL,
	`addresses` text NOT NULL,
	`raw_key` text,
	`sent_at` integer,
	`failure_code` text,
	`requested_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `messages_workspace_idempotency` ON `messages` (`workspace_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `messages_workspace_rfc_message_id` ON `messages` (`workspace_id`,`rfc_message_id`);--> statement-breakpoint
CREATE INDEX `messages_workspace_mailbox_created` ON `messages` (`workspace_id`,`mailbox_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `signatures` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text,
	`user_id` text,
	`owner_key` text NOT NULL,
	`text` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `signatures_workspace_owner` ON `signatures` (`workspace_id`,`owner_key`);--> statement-breakpoint
CREATE TABLE `templates` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`purpose` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `templates_workspace_name` ON `templates` (`workspace_id`,`name`);