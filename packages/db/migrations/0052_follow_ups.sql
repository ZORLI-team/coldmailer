CREATE TABLE `follow_ups` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`thread_id` text PRIMARY KEY NOT NULL,
	`thread_workspace_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`message_id` text NOT NULL,
	`contact_id` text,
	`due_on` text NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `follow_ups_workspace_due` ON `follow_ups` (`workspace_id`,`due_at`);