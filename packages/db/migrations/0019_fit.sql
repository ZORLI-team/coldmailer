CREATE TABLE `fit_scores` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_id` text NOT NULL,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`score` integer,
	`threshold` integer NOT NULL,
	`rule` text,
	`reason` text NOT NULL,
	`model` text,
	`provider` text,
	`prompt_version` text,
	`scored_at` integer NOT NULL,
	`moved_back_by` text,
	`moved_back_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fit_scores_workspace_company` ON `fit_scores` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `fit_scores_workspace_status_company` ON `fit_scores` (`workspace_id`,`status`,`company_id`);