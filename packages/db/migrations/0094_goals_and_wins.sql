CREATE TABLE `goals` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`sells` integer NOT NULL,
	`want` text NOT NULL,
	`look_for` text NOT NULL,
	`wins` text NOT NULL,
	`keeps` text NOT NULL,
	`archived_at` integer,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `goals_workspace_key` ON `goals` (`workspace_id`,`key`);--> statement-breakpoint
CREATE TABLE `wins` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`subject_id` text NOT NULL,
	`company_id` text NOT NULL,
	`contact_id` text,
	`goal` text NOT NULL,
	`goal_name` text NOT NULL,
	`win` text NOT NULL,
	`win_name` text NOT NULL,
	`status` text NOT NULL,
	`link` text,
	`note` text,
	`enrollment_id` text,
	`campaign_id` text,
	`persona_id` text,
	`day` text,
	`won_at` integer,
	`checks` integer NOT NULL,
	`checked_at` integer,
	`next_check_at` integer,
	`task_id` text,
	`recorded_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wins_workspace_subject_goal_win` ON `wins` (`workspace_id`,`subject_id`,`goal`,`win`);--> statement-breakpoint
CREATE INDEX `wins_workspace_company` ON `wins` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `wins_workspace_task` ON `wins` (`workspace_id`,`task_id`);--> statement-breakpoint
CREATE INDEX `wins_workspace_day` ON `wins` (`workspace_id`,`day`);--> statement-breakpoint
ALTER TABLE `persona_versions` ADD `untitled` integer;