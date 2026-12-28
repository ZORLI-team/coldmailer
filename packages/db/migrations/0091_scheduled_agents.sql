ALTER TABLE `task_agents` ADD `scheduled` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `task_agents_scheduled` ON `task_agents` (`workspace_id`,`scheduled`,`last_seen_at`);