CREATE TABLE `attribute_definitions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`applies_to` text NOT NULL,
	`value_type` text NOT NULL,
	`choices` text,
	`archived_at` integer,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attribute_definitions_workspace_target_key` ON `attribute_definitions` (`workspace_id`,`applies_to`,`key`);--> statement-breakpoint
CREATE TABLE `attribute_values` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`attribute_id` text NOT NULL,
	`applies_to` text NOT NULL,
	`entity_id` text NOT NULL,
	`value` text NOT NULL,
	`set_by` text NOT NULL,
	`set_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attribute_values_workspace_attribute_entity` ON `attribute_values` (`workspace_id`,`attribute_id`,`entity_id`);--> statement-breakpoint
CREATE INDEX `attribute_values_workspace_entity` ON `attribute_values` (`workspace_id`,`applies_to`,`entity_id`);