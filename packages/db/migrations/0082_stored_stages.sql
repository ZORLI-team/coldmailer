CREATE TABLE `place_marks` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `kind`, `id`)
);--> statement-breakpoint
ALTER TABLE `companies` ADD `stage` text;--> statement-breakpoint
CREATE INDEX `companies_workspace_stage` ON `companies` (`workspace_id`,`stage`,`id`,`archived_at`);--> statement-breakpoint
CREATE INDEX `companies_workspace_industry` ON `companies` (`workspace_id`,`industry`,`id`);--> statement-breakpoint
ALTER TABLE `contacts` ADD `stage` text;--> statement-breakpoint
CREATE INDEX `contacts_workspace_stage` ON `contacts` (`workspace_id`,`stage`,`id`);--> statement-breakpoint
ALTER TABLE `enrollments` ADD `stage` text;--> statement-breakpoint
CREATE INDEX `enrollments_workspace_stage` ON `enrollments` (`workspace_id`,`stage`,`id`) WHERE stage is not null;--> statement-breakpoint
CREATE TRIGGER `companies_placed` AFTER INSERT ON `companies` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `companies_replaced` AFTER UPDATE OF `domain`, `archived_at` ON `companies`
WHEN old.`domain` IS NOT new.`domain` OR old.`archived_at` IS NOT new.`archived_at` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `companies_unplaced` AFTER DELETE ON `companies` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', old.`id` WHERE old.`id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `contacts_placed` AFTER INSERT ON `contacts` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = new.`workspace_id` AND e.`address` = new.`email` ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `contacts_replaced` AFTER UPDATE OF `email`, `status`, `company_id` ON `contacts`
WHEN old.`email` IS NOT new.`email` OR old.`status` IS NOT new.`status` OR old.`company_id` IS NOT new.`company_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = new.`workspace_id` AND e.`address` = new.`email` ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = old.`workspace_id` AND e.`address` = old.`email` ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `contacts_unplaced` AFTER DELETE ON `contacts` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = old.`workspace_id` AND e.`address` = old.`email` ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = old.`workspace_id` AND e.`contact_id` = old.`id` ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `enrollments_placed` AFTER INSERT ON `enrollments` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `enrollments_replaced` AFTER UPDATE OF `status`, `pause_reason`, `stop_reason`, `steps_sent`, `sequence_id` ON `enrollments`
WHEN old.`status` IS NOT new.`status` OR old.`pause_reason` IS NOT new.`pause_reason` OR old.`stop_reason` IS NOT new.`stop_reason` OR old.`sequence_id` IS NOT new.`sequence_id` OR (old.`steps_sent` = 0) <> (new.`steps_sent` = 0) BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `enrollments_moved` AFTER UPDATE OF `address`, `contact_id` ON `enrollments`
WHEN old.`address` IS NOT new.`address` OR old.`contact_id` IS NOT new.`contact_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', new.`id` WHERE new.`id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT c.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', c.`id` FROM `contacts` c WHERE c.`workspace_id` = old.`workspace_id` AND (c.`id` = old.`contact_id` OR c.`email` = old.`address`) ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = old.`workspace_id` AND e.`address` = old.`address` ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `enrollments_unplaced` AFTER DELETE ON `enrollments` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT c.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', c.`id` FROM `contacts` c WHERE c.`workspace_id` = old.`workspace_id` AND (c.`id` = old.`contact_id` OR c.`email` = old.`address`) ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT e.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', e.`id` FROM `enrollments` e WHERE e.`workspace_id` = old.`workspace_id` AND e.`address` = old.`address` ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `campaigns_placed` AFTER INSERT ON `campaigns` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'sequence', new.`sequence_id` WHERE new.`sequence_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `campaigns_replaced` AFTER UPDATE OF `status`, `sequence_id` ON `campaigns`
WHEN old.`status` IS NOT new.`status` OR old.`sequence_id` IS NOT new.`sequence_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'sequence', new.`sequence_id` WHERE new.`sequence_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'sequence', old.`sequence_id` WHERE old.`sequence_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `campaigns_unplaced` AFTER DELETE ON `campaigns` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'sequence', old.`sequence_id` WHERE old.`sequence_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `result_enrollments_placed` AFTER INSERT ON `result_enrollments` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', new.`enrollment_id` WHERE new.`enrollment_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `result_enrollments_replaced` AFTER UPDATE OF `replied`, `unsubscribed`, `enrollment_id` ON `result_enrollments`
WHEN old.`replied` IS NOT new.`replied` OR old.`unsubscribed` IS NOT new.`unsubscribed` OR old.`enrollment_id` IS NOT new.`enrollment_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', new.`enrollment_id` WHERE new.`enrollment_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', old.`enrollment_id` WHERE old.`enrollment_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `result_enrollments_unplaced` AFTER DELETE ON `result_enrollments` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', old.`enrollment_id` WHERE old.`enrollment_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_briefs_placed` AFTER INSERT ON `research_briefs` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`company_id` WHERE new.`company_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_briefs_replaced` AFTER UPDATE OF `status`, `thin_reason`, `failure_reason`, `company_id`, `started_at` ON `research_briefs`
WHEN old.`status` IS NOT new.`status` OR old.`thin_reason` IS NOT new.`thin_reason` OR old.`failure_reason` IS NOT new.`failure_reason` OR old.`company_id` IS NOT new.`company_id` OR old.`started_at` IS NOT new.`started_at` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`company_id` WHERE new.`company_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', old.`company_id` WHERE old.`company_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_briefs_unplaced` AFTER DELETE ON `research_briefs` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', old.`company_id` WHERE old.`company_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `fit_scores_placed` AFTER INSERT ON `fit_scores` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`company_id` WHERE new.`company_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `fit_scores_replaced` AFTER UPDATE OF `status`, `rule`, `run_id`, `scored_at`, `company_id` ON `fit_scores`
WHEN old.`status` IS NOT new.`status` OR old.`rule` IS NOT new.`rule` OR old.`run_id` IS NOT new.`run_id` OR old.`scored_at` IS NOT new.`scored_at` OR old.`company_id` IS NOT new.`company_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', new.`company_id` WHERE new.`company_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', old.`company_id` WHERE old.`company_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `fit_scores_unplaced` AFTER DELETE ON `fit_scores` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', old.`company_id` WHERE old.`company_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angles_placed` AFTER INSERT ON `angles` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angles_replaced` AFTER UPDATE OF `status`, `run_id`, `written_at`, `contact_id` ON `angles`
WHEN old.`status` IS NOT new.`status` OR old.`run_id` IS NOT new.`run_id` OR old.`written_at` IS NOT new.`written_at` OR old.`contact_id` IS NOT new.`contact_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angles_unplaced` AFTER DELETE ON `angles` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angle_reviews_placed` AFTER INSERT ON `angle_reviews` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angle_reviews_replaced` AFTER UPDATE OF `decision`, `run_id`, `reviewed_at`, `contact_id` ON `angle_reviews`
WHEN old.`decision` IS NOT new.`decision` OR old.`run_id` IS NOT new.`run_id` OR old.`reviewed_at` IS NOT new.`reviewed_at` OR old.`contact_id` IS NOT new.`contact_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `angle_reviews_unplaced` AFTER DELETE ON `angle_reviews` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `tasks_placed` AFTER INSERT ON `tasks`
WHEN new.`contact_id` IS NOT NULL AND new.`run_id` IS NOT NULL BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `tasks_replaced` AFTER UPDATE OF `status`, `blocked_reason`, `needs_person`, `contact_id`, `run_id` ON `tasks`
WHEN old.`status` IS NOT new.`status` OR old.`blocked_reason` IS NOT new.`blocked_reason` OR old.`needs_person` IS NOT new.`needs_person` OR old.`contact_id` IS NOT new.`contact_id` OR old.`run_id` IS NOT new.`run_id` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', new.`contact_id` WHERE new.`contact_id` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `tasks_unplaced` AFTER DELETE ON `tasks`
WHEN old.`contact_id` IS NOT NULL AND old.`run_id` IS NOT NULL BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', old.`contact_id` WHERE old.`contact_id` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `dnc_domains_placed` AFTER INSERT ON `dnc_domains` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'domain', new.`domain` WHERE new.`domain` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `dnc_domains_replaced` AFTER UPDATE OF `domain` ON `dnc_domains`
WHEN old.`domain` IS NOT new.`domain` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'domain', new.`domain` WHERE new.`domain` IS NOT NULL AND new.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'domain', old.`domain` WHERE old.`domain` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `dnc_domains_unplaced` AFTER DELETE ON `dnc_domains` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'domain', old.`domain` WHERE old.`domain` IS NOT NULL AND old.`workspace_id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_batches_placed` AFTER INSERT ON `research_batches` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', q.`id` FROM (SELECT json_extract(i.`value`, '$.companyId') AS `id` FROM json_each(new.`items`) i WHERE new.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued') q WHERE q.`id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_batches_replaced` AFTER UPDATE OF `status`, `items` ON `research_batches` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', q.`id` FROM (SELECT json_extract(i.`value`, '$.companyId') AS `id` FROM json_each(new.`items`) i WHERE new.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued' EXCEPT SELECT json_extract(i.`value`, '$.companyId') FROM json_each(old.`items`) i WHERE old.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued') q WHERE q.`id` IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT new.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', q.`id` FROM (SELECT json_extract(i.`value`, '$.companyId') AS `id` FROM json_each(old.`items`) i WHERE old.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued' EXCEPT SELECT json_extract(i.`value`, '$.companyId') FROM json_each(new.`items`) i WHERE new.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued') q WHERE q.`id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
CREATE TRIGGER `research_batches_unplaced` AFTER DELETE ON `research_batches` BEGIN
  INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT old.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', q.`id` FROM (SELECT json_extract(i.`value`, '$.companyId') AS `id` FROM json_each(old.`items`) i WHERE old.`status` = 'running' AND json_extract(i.`value`, '$.state') = 'queued') q WHERE q.`id` IS NOT NULL ON CONFLICT DO NOTHING;
END;--> statement-breakpoint
INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT `workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'company', `id` FROM `companies` WHERE `workspace_id` IS NOT NULL;--> statement-breakpoint
INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT `workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'enrollment', `id` FROM `enrollments` WHERE `workspace_id` IS NOT NULL;--> statement-breakpoint
INSERT INTO `place_marks`(`workspace_id`, `created_at`, `updated_at`, `kind`, `id`) SELECT c.`workspace_id`, unixepoch() * 1000, unixepoch() * 1000, 'contact', c.`id` FROM `contacts` c WHERE c.`workspace_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `companies` o WHERE o.`id` = c.`company_id` AND o.`workspace_id` = c.`workspace_id`);--> statement-breakpoint
CREATE VIRTUAL TABLE `companies_search` USING fts5(`words`, content='', contentless_delete=1, detail=none, tokenize='trigram');--> statement-breakpoint
INSERT INTO `companies_search`(rowid, `words`) SELECT rowid, coalesce(`name`, '') || char(10) || coalesce(`domain`, '') FROM `companies`;--> statement-breakpoint
CREATE TRIGGER `companies_searchable` AFTER INSERT ON `companies` BEGIN
  INSERT INTO `companies_search`(rowid, `words`) VALUES (new.rowid, coalesce(new.`name`, '') || char(10) || coalesce(new.`domain`, ''));
END;--> statement-breakpoint
CREATE TRIGGER `companies_renamed` AFTER UPDATE OF `name`, `domain` ON `companies`
WHEN old.`name` IS NOT new.`name` OR old.`domain` IS NOT new.`domain` BEGIN
  DELETE FROM `companies_search` WHERE rowid = old.rowid;
  INSERT INTO `companies_search`(rowid, `words`) VALUES (new.rowid, coalesce(new.`name`, '') || char(10) || coalesce(new.`domain`, ''));
END;--> statement-breakpoint
CREATE TRIGGER `companies_unsearchable` AFTER DELETE ON `companies` BEGIN
  DELETE FROM `companies_search` WHERE rowid = old.rowid;
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `contacts_search` USING fts5(`words`, content='', contentless_delete=1, detail=none, tokenize='trigram');--> statement-breakpoint
INSERT INTO `contacts_search`(rowid, `words`) SELECT rowid, coalesce(`name`, '') || char(10) || coalesce(`email`, '') FROM `contacts`;--> statement-breakpoint
CREATE TRIGGER `contacts_searchable` AFTER INSERT ON `contacts` BEGIN
  INSERT INTO `contacts_search`(rowid, `words`) VALUES (new.rowid, coalesce(new.`name`, '') || char(10) || coalesce(new.`email`, ''));
END;--> statement-breakpoint
CREATE TRIGGER `contacts_renamed` AFTER UPDATE OF `name`, `email` ON `contacts`
WHEN old.`name` IS NOT new.`name` OR old.`email` IS NOT new.`email` BEGIN
  DELETE FROM `contacts_search` WHERE rowid = old.rowid;
  INSERT INTO `contacts_search`(rowid, `words`) VALUES (new.rowid, coalesce(new.`name`, '') || char(10) || coalesce(new.`email`, ''));
END;--> statement-breakpoint
CREATE TRIGGER `contacts_unsearchable` AFTER DELETE ON `contacts` BEGIN
  DELETE FROM `contacts_search` WHERE rowid = old.rowid;
END;--> statement-breakpoint
PRAGMA optimize;
