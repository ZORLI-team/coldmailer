CREATE TABLE `provider_app_refresh_failures` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`provider_app_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`failed_at` integer NOT NULL,
	PRIMARY KEY(`provider_app_id`, `mailbox_id`, `failed_at`)
);
--> statement-breakpoint
CREATE INDEX `provider_app_refresh_failures_workspace_app` ON `provider_app_refresh_failures` (`workspace_id`,`provider_app_id`,`failed_at`);--> statement-breakpoint
CREATE TABLE `provider_apps` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`name` text NOT NULL,
	`client_id` text NOT NULL,
	`audience` text NOT NULL,
	`publishing_status` text,
	`tenant_id` text,
	`pubsub_topic` text,
	`secret_expires_at` integer,
	`credentials_version` integer DEFAULT 1 NOT NULL,
	`disabled_at` integer,
	`broken_at` integer,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_apps_workspace_unique_name` ON `provider_apps` (`workspace_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `provider_apps_instance_unique_name` ON `provider_apps` (`name`) WHERE "provider_apps"."workspace_id" is null;