CREATE TABLE `own_site_signals` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`words` text NOT NULL,
	`addresses` text NOT NULL,
	`in_first_emails` integer NOT NULL,
	`version` integer NOT NULL,
	`archived_at` integer,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `own_site_signals_workspace` ON `own_site_signals` (`workspace_id`,`archived_at`);--> statement-breakpoint
DROP INDEX `site_signals_workspace_company_run_code`;--> statement-breakpoint
ALTER TABLE `site_signals` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `site_signals_workspace_company_run_code_version` ON `site_signals` (`workspace_id`,`company_id`,`run`,`code`,`version`);