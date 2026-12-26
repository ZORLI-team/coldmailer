ALTER TABLE `research_batches` ADD `until_done` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `research_batches` ADD `started_before` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `research_batches` ADD `skipped_before` integer DEFAULT 0 NOT NULL;