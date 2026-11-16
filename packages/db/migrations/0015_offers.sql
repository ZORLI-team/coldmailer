CREATE TABLE `approved_answers` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`offer_id` text NOT NULL,
	`number` integer NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`draft_id` text,
	`saved_by` text NOT NULL,
	`removed_at` integer,
	`removed_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `approved_answers_workspace_offer_number` ON `approved_answers` (`workspace_id`,`offer_id`,`number`);--> statement-breakpoint
CREATE TABLE `offer_versions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`offer_id` text NOT NULL,
	`version` integer NOT NULL,
	`name` text NOT NULL,
	`one_liner` text NOT NULL,
	`product_url` text,
	`value_props` text NOT NULL,
	`proof_points` text NOT NULL,
	`pricing_text` text,
	`pricing_published` integer NOT NULL,
	`saved_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `offer_versions_workspace_offer_version` ON `offer_versions` (`workspace_id`,`offer_id`,`version`);--> statement-breakpoint
CREATE TABLE `offers` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`version` integer NOT NULL,
	`answers_added` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `offers_workspace_id` ON `offers` (`workspace_id`,`id`);