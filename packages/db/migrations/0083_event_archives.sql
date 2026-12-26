CREATE TABLE `event_archives` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`object_key` text NOT NULL,
	`events` integer NOT NULL,
	`bytes` integer NOT NULL,
	`first_at` integer NOT NULL,
	`last_at` integer NOT NULL,
	`first_event_id` text NOT NULL,
	`last_event_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `event_archives_workspace_last` ON `event_archives` (`workspace_id`,`last_at`,`id`);--> statement-breakpoint
CREATE INDEX `event_archives_workspace_last_event` ON `event_archives` (`workspace_id`,`last_event_id`);