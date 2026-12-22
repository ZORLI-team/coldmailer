CREATE TABLE `booking_connections` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`label` text NOT NULL,
	`account_uri` text,
	`subscription_uri` text,
	`last_received_at` integer,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `booking_connections_workspace_created` ON `booking_connections` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `booking_connections_workspace_account` ON `booking_connections` (`workspace_id`,`account_uri`);--> statement-breakpoint
CREATE TABLE `meetings` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`provider` text NOT NULL,
	`external_id` text NOT NULL,
	`address` text NOT NULL,
	`contact_id` text,
	`company_id` text,
	`starts_at` integer,
	`status` text NOT NULL,
	`booked_at` integer NOT NULL,
	`cancelled_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meetings_workspace_booking` ON `meetings` (`workspace_id`,`provider`,`external_id`);--> statement-breakpoint
CREATE INDEX `meetings_workspace_company` ON `meetings` (`workspace_id`,`company_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `meetings_workspace_address` ON `meetings` (`workspace_id`,`address`);--> statement-breakpoint
ALTER TABLE `result_counts` ADD `meetings` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `meeting_id` text;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `meeting_at` integer;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `meeting_position` integer;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `meeting_mailbox_id` text;--> statement-breakpoint
CREATE INDEX `result_enrollments_workspace_meeting` ON `result_enrollments` (`workspace_id`,`meeting_at`);