CREATE TABLE `site_signals` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text NOT NULL,
	`run` integer NOT NULL,
	`run_id` text NOT NULL,
	`code` text NOT NULL,
	`present` integer NOT NULL,
	`source_url` text,
	`page_title` text,
	`snippet` text,
	`captured_at` integer,
	`page_hash` text,
	`pages_checked` integer NOT NULL,
	`rendered` integer NOT NULL,
	`observed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_signals_workspace_company_run_code` ON `site_signals` (`workspace_id`,`company_id`,`run`,`code`);--> statement-breakpoint
CREATE INDEX `site_signals_workspace_code_present` ON `site_signals` (`workspace_id`,`code`,`present`);