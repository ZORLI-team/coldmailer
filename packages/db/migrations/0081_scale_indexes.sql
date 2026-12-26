CREATE INDEX `contact_emails_workspace_contact` ON `contact_emails` (`workspace_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `angle_reviews_workspace_enrollment` ON `angle_reviews` (`workspace_id`,`enrollment_id`);--> statement-breakpoint
CREATE INDEX `enrollments_workspace_company_id` ON `enrollments` (`workspace_id`,`company_id`);--> statement-breakpoint
CREATE INDEX `threads_workspace_contact` ON `threads` (`workspace_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `tasks_workspace_id` ON `tasks` (`workspace_id`,`id`);--> statement-breakpoint
CREATE INDEX `tasks_workspace_wake` ON `tasks` (`workspace_id`,`wake_at`) WHERE wake_at is not null;--> statement-breakpoint
CREATE INDEX `tasks_workspace_message` ON `tasks` (`workspace_id`,`message_id`) WHERE message_id is not null;--> statement-breakpoint
PRAGMA optimize;
