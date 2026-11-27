CREATE TABLE `account_commitments` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`value` text,
	`contact_id` text,
	`to_address` text,
	`said_at` integer NOT NULL,
	`thread_id` text,
	`message_id` text,
	`mailbox_id` text,
	`source` text NOT NULL,
	`changed_by` text NOT NULL,
	`dedupe_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_commitments_workspace_dedupe` ON `account_commitments` (`workspace_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `account_commitments_workspace_company` ON `account_commitments` (`workspace_id`,`company_id`,`said_at`);--> statement-breakpoint
CREATE TABLE `account_note_versions` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`note_id` text NOT NULL,
	`version` integer NOT NULL,
	`text` text NOT NULL,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_note_versions_workspace_note_version` ON `account_note_versions` (`workspace_id`,`note_id`,`version`);--> statement-breakpoint
CREATE TABLE `account_notes` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`text` text NOT NULL,
	`version` integer NOT NULL,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_notes_workspace_company` ON `account_notes` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE TABLE `account_relationships` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`kind` text NOT NULL,
	`contact_id` text NOT NULL,
	`related_contact_id` text NOT NULL,
	`thread_id` text,
	`mailbox_id` text,
	`source` text NOT NULL,
	`changed_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_relationships_workspace_pair` ON `account_relationships` (`workspace_id`,`contact_id`,`kind`,`related_contact_id`);--> statement-breakpoint
CREATE INDEX `account_relationships_workspace_company` ON `account_relationships` (`workspace_id`,`company_id`);--> statement-breakpoint
-- CR-124: link existing threads that name no company to the workspace's company with the
-- domain of one of their outside addresses (the sender first, then recipients, then copies);
-- personal mail domains name no company. Runs once; a thread that has a company keeps it.
UPDATE `threads` SET `company_id` = (SELECT `c`.`id` FROM `thread_participants` AS `p` JOIN `companies` AS `c` ON `c`.`workspace_id` = `p`.`workspace_id` AND `c`.`domain` = substr(`p`.`address`, instr(`p`.`address`, '@') + 1) WHERE `p`.`workspace_id` = `threads`.`workspace_id` AND `p`.`thread_id` = `threads`.`id` AND `c`.`domain` NOT IN ('gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'gmx.net', 'web.de', 'mail.com', 'yandex.com', 'yandex.ru', 'zoho.com', 'fastmail.com', 'hey.com', 'qq.com', '163.com', '126.com') ORDER BY CASE `p`.`role` WHEN 'from' THEN 0 WHEN 'to' THEN 1 ELSE 2 END, `c`.`id` LIMIT 1) WHERE `company_id` IS NULL;--> statement-breakpoint
UPDATE `inbox_threads` SET `company_id` = (SELECT `t`.`company_id` FROM `threads` AS `t` WHERE `t`.`workspace_id` = `inbox_threads`.`workspace_id` AND `t`.`id` = `inbox_threads`.`thread_id`) WHERE `company_id` IS NULL;