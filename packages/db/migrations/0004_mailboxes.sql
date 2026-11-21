CREATE TABLE `mailbox_app_links` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`provider_app_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`mailbox_workspace_id` text NOT NULL,
	PRIMARY KEY(`provider_app_id`, `mailbox_id`)
);
--> statement-breakpoint
CREATE INDEX `mailbox_app_links_workspace_app` ON `mailbox_app_links` (`workspace_id`,`provider_app_id`);--> statement-breakpoint
CREATE TABLE `mailbox_credentials` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`mailbox_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`provider_app_id` text,
	`scopes` text,
	`username` text,
	`smtp_host` text,
	`smtp_port` integer,
	`imap_host` text,
	`imap_port` integer
);
--> statement-breakpoint
CREATE INDEX `mailbox_credentials_workspace` ON `mailbox_credentials` (`workspace_id`,`mailbox_id`);--> statement-breakpoint
CREATE TABLE `mailboxes` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`address` text NOT NULL,
	`display_name` text,
	`provider` text NOT NULL,
	`provider_app_id` text,
	`provider_app_scope` text,
	`connected_by` text NOT NULL,
	`connected_at` integer NOT NULL,
	`removed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mailboxes_connected_address` ON `mailboxes` (`address`) WHERE "mailboxes"."removed_at" is null;--> statement-breakpoint
CREATE INDEX `mailboxes_workspace_address` ON `mailboxes` (`workspace_id`,`address`);--> statement-breakpoint
CREATE INDEX `mailboxes_workspace_app` ON `mailboxes` (`workspace_id`,`provider_app_id`);