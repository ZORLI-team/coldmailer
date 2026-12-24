CREATE TABLE `task_agents` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`number` integer NOT NULL,
	`name` text NOT NULL,
	`user_id` text NOT NULL,
	`start_key` text NOT NULL,
	`tools` text NOT NULL,
	`type_ids` text,
	`failures` integer NOT NULL,
	`paused_at` integer,
	`paused_by` text,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_agents_number` ON `task_agents` (`workspace_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `task_agents_start` ON `task_agents` (`workspace_id`,`start_key`);--> statement-breakpoint
CREATE INDEX `task_agents_seen` ON `task_agents` (`workspace_id`,`last_seen_at`);--> statement-breakpoint
CREATE TABLE `task_history` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`task_id` text NOT NULL,
	`version` integer NOT NULL,
	`kind` text NOT NULL,
	`type_id` text NOT NULL,
	`mailbox_id` text,
	`attempt` integer NOT NULL,
	`agent_id` text,
	`user_id` text,
	`note` text,
	`failed` integer NOT NULL,
	`answers` text,
	`data` text,
	PRIMARY KEY(`task_id`, `version`)
);
--> statement-breakpoint
CREATE INDEX `task_history_workspace` ON `task_history` (`workspace_id`,`task_id`,`version`);--> statement-breakpoint
CREATE INDEX `task_history_type` ON `task_history` (`workspace_id`,`type_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `task_history_agent` ON `task_history` (`workspace_id`,`agent_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `task_pauses` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`scope` text NOT NULL,
	`paused_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_pauses_workspace_scope` ON `task_pauses` (`workspace_id`,`scope`);--> statement-breakpoint
CREATE TABLE `task_skips` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`task_id` text NOT NULL,
	`agent_id` text NOT NULL,
	PRIMARY KEY(`agent_id`, `task_id`)
);
--> statement-breakpoint
CREATE INDEX `task_skips_workspace` ON `task_skips` (`workspace_id`,`agent_id`,`task_id`);--> statement-breakpoint
CREATE TABLE `task_type_versions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`type_id` text NOT NULL,
	`version` integer NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`guide` text NOT NULL,
	`fields` text NOT NULL,
	`tools` text NOT NULL,
	`approval` text NOT NULL,
	`priority` text NOT NULL,
	`hold_minutes` integer NOT NULL,
	`paid` integer NOT NULL,
	`small` integer NOT NULL,
	`changed_by` text NOT NULL,
	PRIMARY KEY(`type_id`, `version`)
);
--> statement-breakpoint
CREATE INDEX `task_type_versions_workspace` ON `task_type_versions` (`workspace_id`,`type_id`,`version`);--> statement-breakpoint
CREATE TABLE `task_types` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`version` integer NOT NULL,
	`archived_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_types_workspace_key` ON `task_types` (`workspace_id`,`key`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`type_id` text NOT NULL,
	`type_version` integer NOT NULL,
	`title` text NOT NULL,
	`details` text NOT NULL,
	`fields` text,
	`tools` text NOT NULL,
	`company_id` text,
	`contact_id` text,
	`thread_id` text,
	`mailbox_id` text,
	`work_key` text NOT NULL,
	`for_prospect` integer NOT NULL,
	`needs_approval` integer NOT NULL,
	`hold_ms` integer NOT NULL,
	`small` integer NOT NULL,
	`paid` integer NOT NULL,
	`status` text NOT NULL,
	`blocked_reason` text,
	`needs_person` integer NOT NULL,
	`priority` integer NOT NULL,
	`priority_chosen` integer NOT NULL,
	`due_at` integer,
	`due_order` integer NOT NULL,
	`attempt` integer NOT NULL,
	`version` integer NOT NULL,
	`change_id` text NOT NULL,
	`failures` integer NOT NULL,
	`tries` integer NOT NULL,
	`waits` integer NOT NULL,
	`agent_id` text,
	`person_id` text,
	`last_agent_id` text,
	`take_key` text,
	`taken_at` integer,
	`wake_at` integer,
	`answers` text NOT NULL,
	`agent_note` text,
	`person_note` text,
	`created_by` text NOT NULL,
	`created_by_agent` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `tasks_order` ON `tasks` (`workspace_id`,`status`,`priority`,`due_order`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `tasks_workspace_updated` ON `tasks` (`workspace_id`,`status`,`updated_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_work_unfinished` ON `tasks` (`workspace_id`,`work_key`) WHERE status in ('open', 'taken', 'blocked', 'review');--> statement-breakpoint
CREATE INDEX `tasks_work_done` ON `tasks` (`workspace_id`,`work_key`,`finished_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_take_key` ON `tasks` (`workspace_id`,`take_key`);--> statement-breakpoint
CREATE INDEX `tasks_agent` ON `tasks` (`workspace_id`,`agent_id`);--> statement-breakpoint
CREATE INDEX `tasks_change` ON `tasks` (`workspace_id`,`change_id`);--> statement-breakpoint
CREATE INDEX `tasks_type` ON `tasks` (`workspace_id`,`type_id`,`status`);--> statement-breakpoint
CREATE INDEX `tasks_company` ON `tasks` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `tasks_contact` ON `tasks` (`workspace_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `tasks_wake` ON `tasks` (`wake_at`) WHERE wake_at is not null;