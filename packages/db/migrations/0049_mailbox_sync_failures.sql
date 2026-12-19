ALTER TABLE `mailbox_syncs` ADD `failing_since` integer;--> statement-breakpoint
ALTER TABLE `mailbox_syncs` ADD `last_error_code` text;--> statement-breakpoint
ALTER TABLE `mailbox_syncs` ADD `held_message_id` text;--> statement-breakpoint
ALTER TABLE `mailbox_syncs` ADD `held_attempts` integer DEFAULT 0 NOT NULL;