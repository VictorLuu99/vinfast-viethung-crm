CREATE TABLE `telegram_update_dedup` (
	`update_id` integer PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_tg_dedup_created` ON `telegram_update_dedup` (`created_at`);