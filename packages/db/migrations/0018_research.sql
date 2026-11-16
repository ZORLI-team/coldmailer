CREATE TABLE `evidence` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text NOT NULL,
	`run` integer NOT NULL,
	`rank` integer NOT NULL,
	`source_url` text NOT NULL,
	`page_title` text,
	`snippet` text NOT NULL,
	`supports` text NOT NULL,
	`captured_at` integer NOT NULL,
	`page_hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `evidence_workspace_company_run_rank` ON `evidence` (`workspace_id`,`company_id`,`run`,`rank`);--> statement-breakpoint
CREATE TABLE `research_briefs` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text NOT NULL,
	`run` integer NOT NULL,
	`run_id` text NOT NULL,
	`saved_run` integer,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`status` text NOT NULL,
	`thin_reason` text,
	`failure_reason` text,
	`needs_review` integer NOT NULL,
	`brief` text,
	`facts` text,
	`pages` text NOT NULL,
	`model` text,
	`provider` text,
	`prompt_version` text,
	`started_by` text,
	`started_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `research_briefs_workspace_company` ON `research_briefs` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `research_briefs_workspace_status` ON `research_briefs` (`workspace_id`,`status`);