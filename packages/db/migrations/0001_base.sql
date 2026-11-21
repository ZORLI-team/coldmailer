CREATE TABLE `audit_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`subject` text,
	`before` text,
	`after` text,
	`correlation_id` text
);
--> statement-breakpoint
CREATE INDEX `audit_log_workspace_created` ON `audit_log` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `data_keys` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer NOT NULL,
	`wrapped_key` text NOT NULL,
	`iv` text NOT NULL,
	`retired_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `data_keys_workspace_version` ON `data_keys` (`workspace_id`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `data_keys_instance_version` ON `data_keys` (`version`) WHERE "data_keys"."workspace_id" is null;--> statement-breakpoint
CREATE TABLE `dead_letters` (
	`event_id` text NOT NULL,
	`handler` text NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`event_type` text,
	`error_code` text NOT NULL,
	`error_message` text NOT NULL,
	`attempts` integer NOT NULL,
	`first_failed_at` integer NOT NULL,
	`last_failed_at` integer NOT NULL,
	`message` text,
	`replayed_at` integer,
	PRIMARY KEY(`event_id`, `handler`)
);
--> statement-breakpoint
CREATE INDEX `dead_letters_workspace_created` ON `dead_letters` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `dead_letters_unreplayed` ON `dead_letters` (`created_at`) WHERE "dead_letters"."replayed_at" is null;--> statement-breakpoint
CREATE TABLE `outbox_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`type` text NOT NULL,
	`version` integer NOT NULL,
	`occurred_at` integer NOT NULL,
	`subject` text,
	`actor` text,
	`correlation_id` text NOT NULL,
	`causation_id` text,
	`payload` text NOT NULL,
	`dispatched_at` integer
);
--> statement-breakpoint
CREATE INDEX `outbox_events_workspace_created` ON `outbox_events` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `outbox_events_workspace_correlation` ON `outbox_events` (`workspace_id`,`correlation_id`);--> statement-breakpoint
CREATE INDEX `outbox_events_unsent` ON `outbox_events` (`created_at`) WHERE "outbox_events"."dispatched_at" is null;--> statement-breakpoint
CREATE TABLE `processed_events` (
	`event_id` text NOT NULL,
	`handler` text NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`event_id`, `handler`)
);
--> statement-breakpoint
CREATE INDEX `processed_events_workspace_created` ON `processed_events` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`section` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`value` text NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_workspace_section` ON `settings` (`workspace_id`,`section`);--> statement-breakpoint
CREATE UNIQUE INDEX `settings_instance_section` ON `settings` (`section`) WHERE "settings"."workspace_id" is null;--> statement-breakpoint
CREATE TABLE `vault_entries` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`name` text NOT NULL,
	`ciphertext` text NOT NULL,
	`iv` text NOT NULL,
	`data_key_version` integer NOT NULL,
	`last4` text NOT NULL,
	`updated_by` text,
	`last_used_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vault_entries_workspace_name` ON `vault_entries` (`workspace_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `vault_entries_instance_name` ON `vault_entries` (`name`) WHERE "vault_entries"."workspace_id" is null;