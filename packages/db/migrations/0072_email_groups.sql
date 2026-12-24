CREATE TABLE `email_group_items` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`group_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`run_id` text NOT NULL,
	`position` integer NOT NULL,
	`written_at` integer NOT NULL,
	`left_reason` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_group_items_contact` ON `email_group_items` (`workspace_id`,`group_id`,`contact_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `email_group_items_email` ON `email_group_items` (`workspace_id`,`contact_id`,`run_id`);--> statement-breakpoint
CREATE TABLE `email_groups` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`persona_id` text NOT NULL,
	`written_with` text NOT NULL,
	`status` text NOT NULL,
	`sample_size` integer NOT NULL,
	`stop_reason` text,
	`note` text,
	`started_by` text NOT NULL,
	`decided_by` text,
	`decided_at` integer
);
--> statement-breakpoint
CREATE INDEX `email_groups_workspace_created` ON `email_groups` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `email_groups_reading` ON `email_groups` (`workspace_id`,`campaign_id`,`written_with`) WHERE "email_groups"."status" = 'reading';--> statement-breakpoint
ALTER TABLE `angle_reviews` ADD `group_id` text;