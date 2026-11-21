CREATE TABLE `persona_versions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`persona_id` text NOT NULL,
	`version` integer NOT NULL,
	`name` text NOT NULL,
	`offer_id` text,
	`titles` text NOT NULL,
	`seniority` text NOT NULL,
	`companies` text NOT NULL,
	`signals` text NOT NULL,
	`keywords` text NOT NULL,
	`negatives` text NOT NULL,
	`pains` text NOT NULL,
	`disqualifiers` text NOT NULL,
	`research` text NOT NULL,
	`saved_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `persona_versions_workspace_persona_version` ON `persona_versions` (`workspace_id`,`persona_id`,`version`);--> statement-breakpoint
CREATE TABLE `personas` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`version` integer NOT NULL,
	`offer_id` text,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `personas_workspace_id` ON `personas` (`workspace_id`,`id`);