CREATE TABLE `tracked_links` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`message_id` text NOT NULL,
	`position` integer NOT NULL,
	`url` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracked_links_workspace_message_position` ON `tracked_links` (`workspace_id`,`message_id`,`position`);--> statement-breakpoint
CREATE TABLE `tracking_controls` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`target` text NOT NULL,
	`target_id` text NOT NULL,
	`position` integer NOT NULL,
	`opens` integer,
	`clicks` integer,
	`untracked_links` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracking_controls_workspace_target` ON `tracking_controls` (`workspace_id`,`target`,`target_id`,`position`);--> statement-breakpoint
CREATE TABLE `tracking_events` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`kind` text NOT NULL,
	`link_position` integer,
	`method` text NOT NULL,
	`ip_prefix` text,
	`user_agent` text,
	`country` text,
	`asn` integer,
	`occurred_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tracking_events_workspace_message` ON `tracking_events` (`workspace_id`,`message_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `tracking_events_workspace_expires` ON `tracking_events` (`workspace_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `tracking_expiry` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`events_workspace_id` text PRIMARY KEY NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tracking_expiry_workspace_due` ON `tracking_expiry` (`workspace_id`,`due_at`);