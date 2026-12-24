CREATE TABLE `mailbox_bounce_limits` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`mailbox_id` text PRIMARY KEY NOT NULL,
	`pause_rate` real,
	`pause_min` integer,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mailbox_bounce_limits_workspace` ON `mailbox_bounce_limits` (`workspace_id`,`mailbox_id`);