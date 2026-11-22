CREATE TABLE `resource_scopes` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`owner_id` text,
	`scope` text NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	PRIMARY KEY(`resource_type`, `resource_id`)
);
--> statement-breakpoint
CREATE INDEX `resource_scopes_workspace_type` ON `resource_scopes` (`workspace_id`,`resource_type`,`resource_id`);--> statement-breakpoint
CREATE INDEX `resource_scopes_workspace_owner` ON `resource_scopes` (`workspace_id`,`owner_id`,`state`);--> statement-breakpoint
CREATE INDEX `resource_scopes_workspace_state` ON `resource_scopes` (`workspace_id`,`state`,`resource_id`);