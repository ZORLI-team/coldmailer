CREATE TABLE `enrollments` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`sequence_id` text NOT NULL,
	`sequence_version` integer NOT NULL,
	`mailbox_id` text NOT NULL,
	`address` text NOT NULL,
	`address_hash` text NOT NULL,
	`name` text,
	`company_domain` text,
	`contact_id` text,
	`company_id` text,
	`time_zone` text NOT NULL,
	`slot_values` text NOT NULL,
	`status` text NOT NULL,
	`pause_reason` text,
	`resume_at` integer,
	`stop_reason` text,
	`steps_sent` integer NOT NULL,
	`last_sent_at` integer,
	`first_message_id` text,
	`thread_subject` text,
	`rfc_message_ids` text NOT NULL,
	`provider_thread_id` text,
	`replies_seen_at` integer NOT NULL,
	`send_attempts` integer NOT NULL,
	`enrolled_by` text NOT NULL,
	`ended_at` integer
);
--> statement-breakpoint
CREATE INDEX `enrollments_workspace_sequence` ON `enrollments` (`workspace_id`,`sequence_id`,`id`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_address` ON `enrollments` (`workspace_id`,`address`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_company` ON `enrollments` (`workspace_id`,`company_domain`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_first_message` ON `enrollments` (`workspace_id`,`first_message_id`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_mailbox` ON `enrollments` (`workspace_id`,`mailbox_id`,`status`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_status` ON `enrollments` (`workspace_id`,`status`,`id`);--> statement-breakpoint
CREATE TABLE `sequence_addresses` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`address_hash` text NOT NULL,
	`enrollment_workspace_id` text NOT NULL,
	`enrollment_id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sequence_addresses_workspace_hash` ON `sequence_addresses` (`workspace_id`,`address_hash`);--> statement-breakpoint
CREATE TABLE `sequence_steps` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sequence_id` text NOT NULL,
	`version` integer NOT NULL,
	`position` integer NOT NULL,
	`delay_days` integer NOT NULL,
	`subject` text,
	`body` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sequence_steps_workspace_sequence_version_position` ON `sequence_steps` (`workspace_id`,`sequence_id`,`version`,`position`);--> statement-breakpoint
CREATE TABLE `sequences` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`version` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sequences_workspace_id` ON `sequences` (`workspace_id`,`id`);