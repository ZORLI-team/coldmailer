CREATE TABLE `campaign_mailboxes` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`campaign_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `campaign_mailboxes_workspace_campaign_mailbox` ON `campaign_mailboxes` (`workspace_id`,`campaign_id`,`mailbox_id`);--> statement-breakpoint
CREATE INDEX `campaign_mailboxes_workspace_mailbox` ON `campaign_mailboxes` (`workspace_id`,`mailbox_id`);--> statement-breakpoint
CREATE TABLE `campaigns` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`offer_id` text,
	`persona_id` text NOT NULL,
	`persona_version` integer NOT NULL,
	`sequence_id` text NOT NULL,
	`subjects` text NOT NULL,
	`footer` text,
	`status` text NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`launched_at` integer,
	`launched_by` text,
	`paused_at` integer
);
--> statement-breakpoint
CREATE INDEX `campaigns_workspace_id` ON `campaigns` (`workspace_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `campaigns_workspace_sequence` ON `campaigns` (`workspace_id`,`sequence_id`);--> statement-breakpoint
CREATE INDEX `campaigns_workspace_persona` ON `campaigns` (`workspace_id`,`persona_id`);--> statement-breakpoint
CREATE INDEX `campaigns_workspace_offer` ON `campaigns` (`workspace_id`,`offer_id`);--> statement-breakpoint
CREATE TABLE `company_claims` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`company_domain` text NOT NULL,
	`company_id` text,
	`campaign_id` text NOT NULL,
	`enrollment_id` text,
	`claimed_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_claims_workspace_domain` ON `company_claims` (`workspace_id`,`company_domain`);--> statement-breakpoint
CREATE INDEX `company_claims_workspace_company` ON `company_claims` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `company_claims_workspace_campaign` ON `company_claims` (`workspace_id`,`campaign_id`);--> statement-breakpoint
CREATE TABLE `dnc_domains` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`domain` text NOT NULL,
	`source` text NOT NULL,
	`added_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dnc_domains_workspace_domain` ON `dnc_domains` (`workspace_id`,`domain`);