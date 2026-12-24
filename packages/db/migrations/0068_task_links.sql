CREATE TABLE `task_links` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`task_id` text NOT NULL,
	`waits_for_id` text NOT NULL,
	`if_it_fails` text NOT NULL,
	`go_on_at` integer,
	PRIMARY KEY(`task_id`, `waits_for_id`)
);
--> statement-breakpoint
CREATE INDEX `task_links_workspace` ON `task_links` (`workspace_id`,`task_id`);--> statement-breakpoint
CREATE INDEX `task_links_waits_for` ON `task_links` (`workspace_id`,`waits_for_id`);