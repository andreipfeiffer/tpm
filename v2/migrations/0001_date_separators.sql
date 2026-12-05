CREATE TABLE `date_separators` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`user_id` int unsigned NOT NULL,
	`month` tinyint unsigned NOT NULL,
	`day` tinyint unsigned NOT NULL,
	`year` smallint unsigned,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `date_separators_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `date_separators` ADD CONSTRAINT `date_separators_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `date_separators_user_idx` ON `date_separators` (`user_id`,`month`,`day`);--> statement-breakpoint
-- Existing users get the default separator: 1 January, every year.
INSERT INTO `date_separators` (`user_id`, `month`, `day`) SELECT `id`, 1, 1 FROM `users`;
