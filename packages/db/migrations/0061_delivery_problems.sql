CREATE TABLE `delivery_problems` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`key` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`domain` text NOT NULL,
	`recipient_hash` text NOT NULL,
	`problem` text NOT NULL,
	`status` text,
	`occurred_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `delivery_problems_workspace_occurred` ON `delivery_problems` (`workspace_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `delivery_problems_workspace_recipient` ON `delivery_problems` (`workspace_id`,`recipient_hash`);--> statement-breakpoint
CREATE INDEX `delivery_problems_workspace_message` ON `delivery_problems` (`workspace_id`,`message_id`);