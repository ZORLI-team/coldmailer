DROP INDEX `drafts_workspace_message_holding`;--> statement-breakpoint
ALTER TABLE `drafts` ADD `is_nudge` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `drafts_workspace_message_kind` ON `drafts` (`workspace_id`,`message_id`,`is_holding`,`is_nudge`);--> statement-breakpoint
ALTER TABLE `follow_ups` ADD `kind` text DEFAULT 'not_now' NOT NULL;