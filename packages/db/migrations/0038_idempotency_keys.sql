CREATE TABLE `idempotency_keys` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`key` text NOT NULL,
	`route` text NOT NULL,
	`body_hash` text NOT NULL,
	`status` integer,
	`response` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idempotency_keys_workspace_key` ON `idempotency_keys` (`workspace_id`,`key`);