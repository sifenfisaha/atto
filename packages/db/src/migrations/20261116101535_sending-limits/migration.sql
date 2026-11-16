CREATE TABLE `send_event` (
	`id` text PRIMARY KEY,
	`workspace_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`recipients` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_send_event_workspace_id_workspace_id_fk` FOREIGN KEY (`workspace_id`) REFERENCES `workspace`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `workspace` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
CREATE INDEX `send_event_workspace_idx` ON `send_event` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `send_event_mailbox_idx` ON `send_event` (`mailbox_id`,`created_at`);