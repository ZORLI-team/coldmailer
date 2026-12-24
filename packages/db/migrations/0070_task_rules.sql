CREATE TABLE `task_rule_runs` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`rule_id` text NOT NULL,
	`cause` text NOT NULL,
	`outcome` text NOT NULL,
	`company_id` text,
	`contact_id` text,
	`task_ids` text,
	PRIMARY KEY(`rule_id`, `cause`)
);
--> statement-breakpoint
CREATE INDEX `task_rule_runs_workspace` ON `task_rule_runs` (`workspace_id`,`rule_id`,`outcome`,`created_at`);--> statement-breakpoint
CREATE INDEX `task_rule_runs_contact` ON `task_rule_runs` (`workspace_id`,`contact_id`);--> statement-breakpoint
CREATE TABLE `task_rules` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`version` integer NOT NULL,
	`is_on` integer NOT NULL,
	`start` text NOT NULL,
	`content` text NOT NULL,
	`changed_by` text NOT NULL,
	`removed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_rules_workspace_key` ON `task_rules` (`workspace_id`,`key`);--> statement-breakpoint
CREATE INDEX `task_rules_start` ON `task_rules` (`workspace_id`,`start`,`is_on`);--> statement-breakpoint
DROP INDEX `drafts_workspace_message`;--> statement-breakpoint
ALTER TABLE `drafts` ADD `is_holding` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `drafts_workspace_message_holding` ON `drafts` (`workspace_id`,`message_id`,`is_holding`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `rule_id` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `ask_first` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `assignee_id` text;