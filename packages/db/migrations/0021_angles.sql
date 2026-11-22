CREATE TABLE `angles` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`contact_id` text NOT NULL,
	`company_id` text NOT NULL,
	`run_id` text NOT NULL,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`offer_id` text,
	`offer_version` integer,
	`status` text NOT NULL,
	`reason` text,
	`use_case` text,
	`pain` text,
	`template` text NOT NULL,
	`slots` text NOT NULL,
	`subject` text,
	`body` text,
	`claims` text NOT NULL,
	`failed_checks` text NOT NULL,
	`attempts` integer NOT NULL,
	`model` text,
	`provider` text,
	`prompt_version` text,
	`written_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `angles_workspace_contact_run` ON `angles` (`workspace_id`,`contact_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `angles_workspace_contact_written` ON `angles` (`workspace_id`,`contact_id`,`written_at`);--> statement-breakpoint
CREATE INDEX `angles_workspace_company` ON `angles` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `angles_workspace_status_written` ON `angles` (`workspace_id`,`status`,`written_at`);