CREATE TABLE `draft_approvals` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`version` integer NOT NULL,
	`drafted_version` integer,
	`edited` integer NOT NULL,
	`diff` text NOT NULL,
	`state` text NOT NULL,
	`approved_by` text NOT NULL,
	`approved_at` integer NOT NULL,
	`send_at` integer NOT NULL,
	`undone_by` text,
	`undone_at` integer,
	`released_at` integer,
	`sent_at` integer,
	`message_id` text,
	`outcome_code` text
);
--> statement-breakpoint
CREATE INDEX `draft_approvals_workspace_draft` ON `draft_approvals` (`workspace_id`,`draft_id`,`approved_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `draft_approvals_workspace_live` ON `draft_approvals` (`workspace_id`,`draft_id`) WHERE "draft_approvals"."state" in ('pending', 'released');--> statement-breakpoint
CREATE TABLE `draft_reminders` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`draft_id` text PRIMARY KEY NOT NULL,
	`draft_workspace_id` text NOT NULL,
	`waiting_since` integer NOT NULL,
	`remind_at` integer,
	`escalate_at` integer,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `draft_reminders_workspace_due` ON `draft_reminders` (`workspace_id`,`due_at`);