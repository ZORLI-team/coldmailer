CREATE TABLE `companies` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`domain` text NOT NULL,
	`employees` integer,
	`industry` text,
	`location` text,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`import_id` text,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_workspace_domain` ON `companies` (`workspace_id`,`domain`);--> statement-breakpoint
CREATE INDEX `companies_workspace_id` ON `companies` (`workspace_id`,`id`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`email` text,
	`name` text,
	`first_name` text,
	`title` text,
	`time_zone` text,
	`status` text NOT NULL,
	`import_id` text,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contacts_workspace_email` ON `contacts` (`workspace_id`,`email`);--> statement-breakpoint
CREATE INDEX `contacts_workspace_company` ON `contacts` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE TABLE `imports` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`file_name` text,
	`mapping` text,
	`rows` integer NOT NULL,
	`companies_added` integer NOT NULL,
	`contacts_added` integer NOT NULL,
	`skipped` text NOT NULL,
	`imported_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `imports_workspace_created` ON `imports` (`workspace_id`,`created_at`);