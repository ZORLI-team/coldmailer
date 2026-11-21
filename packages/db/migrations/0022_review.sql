CREATE TABLE `angle_reviews` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`contact_id` text NOT NULL,
	`run_id` text NOT NULL,
	`company_id` text NOT NULL,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`decision` text NOT NULL,
	`reason` text,
	`edited` integer NOT NULL,
	`slots` text,
	`sequence_id` text,
	`mailbox_id` text,
	`enrollment_id` text,
	`reviewed_by` text NOT NULL,
	`reviewed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `angle_reviews_workspace_contact_run` ON `angle_reviews` (`workspace_id`,`contact_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `angle_reviews_workspace_persona_reviewed` ON `angle_reviews` (`workspace_id`,`persona_id`,`reviewed_at`);--> statement-breakpoint
CREATE TABLE `calibration_marks` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`persona_id` text NOT NULL,
	`company_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`mark` text NOT NULL,
	`marked_by` text NOT NULL,
	`marked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calibration_marks_workspace_persona_company` ON `calibration_marks` (`workspace_id`,`persona_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `calibration_marks_workspace_persona_marked` ON `calibration_marks` (`workspace_id`,`persona_id`,`marked_at`);--> statement-breakpoint
CREATE TABLE `calibrations` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`company_ids` text NOT NULL,
	`started_by` text NOT NULL,
	`started_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calibrations_workspace_persona` ON `calibrations` (`workspace_id`,`persona_id`);--> statement-breakpoint
CREATE TABLE `persona_proposals` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`persona_id` text NOT NULL,
	`key` text NOT NULL,
	`change` text NOT NULL,
	`signals` integer NOT NULL,
	`based_on_version` integer NOT NULL,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `persona_proposals_workspace_persona_key` ON `persona_proposals` (`workspace_id`,`persona_id`,`key`);