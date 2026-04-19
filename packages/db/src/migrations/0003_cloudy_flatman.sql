CREATE TABLE `telegram_sessions` (
	`chat_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`state_key` text NOT NULL,
	`state_data` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_tg_sessions_expires` ON `telegram_sessions` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_users_telegram_chat_id` ON `users` (`telegram_chat_id`) WHERE "users"."telegram_chat_id" IS NOT NULL;