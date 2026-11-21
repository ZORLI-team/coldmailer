CREATE TABLE `sending_domain_rechecks` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`domain_id` text PRIMARY KEY NOT NULL,
	`domain_workspace_id` text NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sending_domain_rechecks_workspace_due` ON `sending_domain_rechecks` (`workspace_id`,`due_at`);--> statement-breakpoint
CREATE TABLE `sending_domains` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`domain` text NOT NULL,
	`dkim_selector` text,
	`status` text NOT NULL,
	`checks` text,
	`checked_at` integer,
	`failing_since` integer,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sending_domains_workspace_domain` ON `sending_domains` (`workspace_id`,`domain`);--> statement-breakpoint
CREATE INDEX `sending_domains_workspace_status` ON `sending_domains` (`workspace_id`,`status`);