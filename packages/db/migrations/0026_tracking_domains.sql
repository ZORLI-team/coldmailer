CREATE TABLE `tracking_domains` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`hostname` text NOT NULL,
	`website_url` text NOT NULL,
	`status` text NOT NULL,
	`custom_hostname_id` text NOT NULL,
	`hostname_status` text,
	`certificate_status` text,
	`problem` text,
	`checked_at` integer,
	`active_since` integer,
	`paused_since` integer,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracking_domains_workspace_hostname` ON `tracking_domains` (`workspace_id`,`hostname`);--> statement-breakpoint
CREATE INDEX `tracking_domains_workspace_status` ON `tracking_domains` (`workspace_id`,`status`);--> statement-breakpoint
CREATE TABLE `tracking_hostnames` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`hostname` text PRIMARY KEY NOT NULL,
	`domain_id` text NOT NULL,
	`domain_workspace_id` text NOT NULL,
	`website_url` text NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tracking_hostnames_workspace_due` ON `tracking_hostnames` (`workspace_id`,`due_at`);--> statement-breakpoint
CREATE INDEX `tracking_hostnames_workspace_domain` ON `tracking_hostnames` (`workspace_id`,`domain_id`);