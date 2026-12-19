CREATE TABLE `crm_records` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`provider` text NOT NULL,
	`company_id` text NOT NULL,
	`remote_company_id` text NOT NULL,
	`remote_deal_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_records_workspace_provider_company` ON `crm_records` (`workspace_id`,`provider`,`company_id`);