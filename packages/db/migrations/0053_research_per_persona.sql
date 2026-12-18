DROP INDEX `fit_scores_workspace_company`;--> statement-breakpoint
CREATE UNIQUE INDEX `fit_scores_workspace_company_persona` ON `fit_scores` (`workspace_id`,`company_id`,`persona_id`);--> statement-breakpoint
DROP INDEX `research_briefs_workspace_company`;--> statement-breakpoint
CREATE UNIQUE INDEX `research_briefs_workspace_company_persona` ON `research_briefs` (`workspace_id`,`company_id`,`persona_id`);