DROP INDEX `tracking_controls_workspace_target`;--> statement-breakpoint
ALTER TABLE `tracking_controls` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `tracking_controls` SET `version` = COALESCE((SELECT `version` FROM `sequences` WHERE `sequences`.`id` = `tracking_controls`.`target_id` AND `sequences`.`workspace_id` = `tracking_controls`.`workspace_id`), 0) WHERE `target` = 'step';--> statement-breakpoint
CREATE UNIQUE INDEX `tracking_controls_workspace_target` ON `tracking_controls` (`workspace_id`,`target`,`target_id`,`version`,`position`);