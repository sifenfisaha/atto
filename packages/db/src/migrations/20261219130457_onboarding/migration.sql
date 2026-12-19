ALTER TABLE `workspace` ADD `onboarded_at` integer;--> statement-breakpoint
-- Workspaces from before guided setup existed are already set up.
UPDATE `workspace` SET `onboarded_at` = cast(unixepoch('subsecond') * 1000 as integer);--> statement-breakpoint
-- Accounts from before email verification were tied to an invited address.
UPDATE `user` SET `email_verified` = 1;--> statement-breakpoint
DROP INDEX IF EXISTS `domain_name_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `domain_workspace_name_idx` ON `domain` (`workspace_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `domain_active_name_idx` ON `domain` (`name`) WHERE "domain"."server_id" is not null;
