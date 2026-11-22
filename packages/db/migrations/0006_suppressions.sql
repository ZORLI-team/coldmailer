CREATE TABLE `suppressions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`address_hash` text PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`source_workspace_id` text,
	`suppressed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `suppressions_workspace_suppressed` ON `suppressions` (`workspace_id`,`suppressed_at`);