CREATE TABLE `api_keys` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`permissions` text NOT NULL,
	`secret_hash` text NOT NULL,
	`prefix` text NOT NULL,
	`created_by` text NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer,
	`revoked_by` text
);
--> statement-breakpoint
CREATE INDEX `api_keys_workspace_created` ON `api_keys` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `webhook_deliveries` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`endpoint_id` text NOT NULL,
	`event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer NOT NULL,
	`response_status` integer,
	`error` text,
	`last_attempt_at` integer,
	`next_attempt_at` integer,
	`give_up_at` integer NOT NULL,
	`delivered_at` integer,
	`replay_of` text,
	`replayed_by` text
);
--> statement-breakpoint
CREATE INDEX `webhook_deliveries_workspace_endpoint_created` ON `webhook_deliveries` (`workspace_id`,`endpoint_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `webhook_deliveries_workspace_event_endpoint` ON `webhook_deliveries` (`workspace_id`,`event_id`,`endpoint_id`) WHERE replay_of is null;--> statement-breakpoint
CREATE TABLE `webhook_endpoints` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`description` text NOT NULL,
	`events` text NOT NULL,
	`status` text NOT NULL,
	`secret_last4` text NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `webhook_endpoints_workspace_created` ON `webhook_endpoints` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `webhook_retries` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`delivery_id` text PRIMARY KEY NOT NULL,
	`delivery_workspace_id` text NOT NULL,
	`due_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `webhook_retries_workspace_due` ON `webhook_retries` (`workspace_id`,`due_at`);