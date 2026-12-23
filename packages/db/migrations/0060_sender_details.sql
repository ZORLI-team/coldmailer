CREATE TABLE `mailbox_sender_details` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`mailbox_id` text PRIMARY KEY NOT NULL,
	`name` text,
	`title` text,
	`phone` text,
	`booking_link` text,
	`tags` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mailbox_sender_details_workspace` ON `mailbox_sender_details` (`workspace_id`,`mailbox_id`);