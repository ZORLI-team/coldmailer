CREATE TABLE `result_counts` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`campaign` text NOT NULL,
	`day` text NOT NULL,
	`dimension` text NOT NULL,
	`key` text NOT NULL,
	`label` text,
	`sent` integer NOT NULL,
	`replied` integer NOT NULL,
	`positive` integer NOT NULL,
	`unsubscribed` integer NOT NULL,
	`drafts` integer NOT NULL,
	`unedited` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `result_counts_workspace_campaign_day_key` ON `result_counts` (`workspace_id`,`campaign`,`day`,`dimension`,`key`);--> statement-breakpoint
CREATE TABLE `result_drafts` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`model_key` text NOT NULL,
	`edited` integer NOT NULL,
	`thread_id` text,
	`enrollment_id` text,
	`mailbox_id` text,
	`campaign_id` text,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `result_drafts_workspace_key` ON `result_drafts` (`workspace_id`,`key`);--> statement-breakpoint
CREATE INDEX `result_drafts_workspace_at` ON `result_drafts` (`workspace_id`,`at`);--> statement-breakpoint
CREATE TABLE `result_enrollments` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`enrollment_id` text PRIMARY KEY NOT NULL,
	`sequence_id` text NOT NULL,
	`campaign_id` text,
	`persona_id` text,
	`contact_id` text,
	`company_id` text,
	`angle_key` text,
	`angle_label` text,
	`angle_model` text,
	`thread_id` text,
	`replied` integer NOT NULL,
	`positive` integer NOT NULL,
	`unsubscribed` integer NOT NULL,
	`intent` text,
	`label_message_id` text,
	`reply_position` integer,
	`reply_mailbox_id` text,
	`replied_at` integer,
	`unsubscribed_at` integer,
	`enrolled_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `result_enrollments_workspace_enrollment` ON `result_enrollments` (`workspace_id`,`enrollment_id`);--> statement-breakpoint
CREATE INDEX `result_enrollments_workspace_replied` ON `result_enrollments` (`workspace_id`,`replied_at`);--> statement-breakpoint
CREATE INDEX `result_enrollments_workspace_unsubscribed` ON `result_enrollments` (`workspace_id`,`unsubscribed_at`);--> statement-breakpoint
CREATE TABLE `result_sends` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`message_id` text PRIMARY KEY NOT NULL,
	`enrollment_id` text NOT NULL,
	`position` integer NOT NULL,
	`mailbox_id` text NOT NULL,
	`domain` text NOT NULL,
	`campaign_id` text,
	`persona_id` text,
	`angle_key` text,
	`angle_model` text,
	`sent_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `result_sends_workspace_sent` ON `result_sends` (`workspace_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `result_sends_workspace_enrollment` ON `result_sends` (`workspace_id`,`enrollment_id`);