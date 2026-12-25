DROP TABLE `model_profiles`;--> statement-breakpoint
DROP TABLE `model_spend`;--> statement-breakpoint
DROP TABLE `model_usage`;--> statement-breakpoint
DROP TABLE `persona_agent_conversations`;--> statement-breakpoint
DELETE FROM `vault_entries` WHERE `name` LIKE 'models.key.%';--> statement-breakpoint
DELETE FROM `settings` WHERE `section` IN ('models', 'model_gateway');--> statement-breakpoint
UPDATE `settings` SET `value` = json_remove(`value`, '$.replies', '$.research'), `version` = `version` + 1 WHERE `section` = 'agent_work';