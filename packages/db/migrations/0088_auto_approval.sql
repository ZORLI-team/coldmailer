CREATE TABLE `auto_approval_rules` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`rules_workspace_id` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`min_score` integer NOT NULL,
	`allow_guessed` integer NOT NULL,
	`read_first` integer NOT NULL,
	`per_day` integer NOT NULL,
	`taking_back` integer NOT NULL,
	`stop_reason` text,
	`base_url` text NOT NULL,
	`version` integer NOT NULL,
	`changed_by` text NOT NULL,
	`changed_at` integer NOT NULL,
	`due_at` integer
);
--> statement-breakpoint
CREATE INDEX `auto_approval_rules_workspace_due` ON `auto_approval_rules` (`workspace_id`,`due_at`);--> statement-breakpoint
ALTER TABLE `angles` ADD `auto_refused` text;--> statement-breakpoint
ALTER TABLE `angle_reviews` ADD `automatic` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `angle_reviews_workspace_automatic` ON `angle_reviews` (`workspace_id`,`automatic`,`reviewed_at`);