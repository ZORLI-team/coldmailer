CREATE TABLE `inbox_search_documents` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`message_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`subject` text NOT NULL,
	`sender` text NOT NULL,
	`recipients` text NOT NULL,
	`body` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inbox_search_documents_workspace_message` ON `inbox_search_documents` (`workspace_id`,`message_id`);--> statement-breakpoint
CREATE INDEX `inbox_search_documents_workspace_thread` ON `inbox_search_documents` (`workspace_id`,`thread_id`);--> statement-breakpoint
CREATE TABLE `inbox_threads` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`thread_id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`subject` text NOT NULL,
	`participants` text NOT NULL,
	`contact_id` text,
	`company_id` text,
	`last_activity_at` integer NOT NULL,
	`last_inbound_at` integer,
	`last_direction` text,
	`latest_message_id` text,
	`message_count` integer NOT NULL,
	`intent` text,
	`triage_status` text,
	`needs_reply` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inbox_threads_workspace_activity` ON `inbox_threads` (`workspace_id`,`last_activity_at`,`thread_id`);--> statement-breakpoint
CREATE INDEX `inbox_threads_workspace_mailbox_activity` ON `inbox_threads` (`workspace_id`,`mailbox_id`,`last_activity_at`,`thread_id`);--> statement-breakpoint
CREATE TABLE `saved_views` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`filters` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `thread_counters` (
	`workspace_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`mailbox_id` text NOT NULL,
	`counter` text NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `thread_counters_workspace_mailbox_counter` ON `thread_counters` (`workspace_id`,`mailbox_id`,`counter`);--> statement-breakpoint
CREATE INDEX `messages_workspace_thread` ON `messages` (`workspace_id`,`thread_id`,`sent_at`);--> statement-breakpoint
CREATE VIRTUAL TABLE `inbox_search` USING fts5(`subject`, `sender`, `recipients`, `body`, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2');--> statement-breakpoint
CREATE TRIGGER `inbox_search_documents_indexed` AFTER INSERT ON `inbox_search_documents` BEGIN
	INSERT INTO `inbox_search`(`rowid`, `subject`, `sender`, `recipients`, `body`) VALUES (new.`seq`, new.`subject`, new.`sender`, new.`recipients`, new.`body`);
	UPDATE `inbox_search_documents` SET `body` = '' WHERE `seq` = new.`seq`;
END;--> statement-breakpoint
CREATE TRIGGER `inbox_search_documents_removed` AFTER DELETE ON `inbox_search_documents` BEGIN
	DELETE FROM `inbox_search` WHERE `rowid` = old.`seq`;
END;
