ALTER TABLE `angles` ADD `edited_slots` text;--> statement-breakpoint
ALTER TABLE `angles` ADD `edited_by` text;--> statement-breakpoint
ALTER TABLE `angles` ADD `edited_by_agent` integer;--> statement-breakpoint
ALTER TABLE `angles` ADD `edited_at` integer;--> statement-breakpoint
ALTER TABLE `result_counts` ADD `bounced` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `subject_key` text;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `subject_label` text;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `bounced` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `bounce_position` integer;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `bounce_mailbox_id` text;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `bounced_at` integer;--> statement-breakpoint
CREATE INDEX `result_enrollments_workspace_bounced` ON `result_enrollments` (`workspace_id`,`bounced_at`);--> statement-breakpoint
ALTER TABLE `result_sends` ADD `subject_key` text;