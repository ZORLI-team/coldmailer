DROP INDEX `drafts_workspace_status`;--> statement-breakpoint
CREATE INDEX `drafts_workspace_status_updated` ON `drafts` (`workspace_id`,`status`,`updated_at`,`id`);--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `unsubscribe_position` integer;--> statement-breakpoint
ALTER TABLE `result_enrollments` ADD `unsubscribe_mailbox_id` text;--> statement-breakpoint
CREATE INDEX `companies_workspace_name` ON `companies` (`workspace_id`,coalesce("name", "domain") collate nocase,`id`);--> statement-breakpoint
CREATE INDEX `contacts_workspace_id` ON `contacts` (`workspace_id`,`id`);--> statement-breakpoint
CREATE INDEX `fit_scores_workspace_status_score` ON `fit_scores` (`workspace_id`,`status`,coalesce("score", -1) desc,`company_id`,`persona_id`);--> statement-breakpoint
CREATE INDEX `outbox_events_workspace_subject` ON `outbox_events` (`workspace_id`,`subject`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_sequence_status` ON `enrollments` (`workspace_id`,`sequence_id`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `result_sends_workspace_persona_sent` ON `result_sends` (`workspace_id`,`persona_id`,`sent_at`,`message_id`);--> statement-breakpoint
CREATE INDEX `webhook_deliveries_workspace_endpoint_id` ON `webhook_deliveries` (`workspace_id`,`endpoint_id`,`id`);--> statement-breakpoint
UPDATE `result_enrollments` SET `unsubscribe_position` = `reply_position`, `unsubscribe_mailbox_id` = `reply_mailbox_id` WHERE `unsubscribed` = 1 AND `replied` = 1 AND `intent` = 'unsubscribe';--> statement-breakpoint
PRAGMA optimize;
