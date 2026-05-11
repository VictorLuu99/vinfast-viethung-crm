CREATE TABLE `price_policies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`start_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`branch_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_pp_active_dates` ON `price_policies` (`active`,`start_at`,`end_at`);--> statement-breakpoint
CREATE INDEX `idx_pp_branch` ON `price_policies` (`branch_id`);--> statement-breakpoint
CREATE TABLE `price_policy_targets` (
	`policy_id` text NOT NULL,
	`item_type` text NOT NULL,
	`item_id` text NOT NULL,
	PRIMARY KEY(`policy_id`, `item_type`, `item_id`),
	FOREIGN KEY (`policy_id`) REFERENCES `price_policies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_ppt_item` ON `price_policy_targets` (`item_type`,`item_id`);
--> statement-breakpoint
CREATE TRIGGER trg_pp_dates BEFORE INSERT ON price_policies
FOR EACH ROW WHEN NEW.end_at <= NEW.start_at
BEGIN SELECT RAISE(ABORT, 'price_policies: end_at must be > start_at'); END;
--> statement-breakpoint
CREATE TRIGGER trg_pp_dates_upd BEFORE UPDATE OF start_at, end_at ON price_policies
FOR EACH ROW WHEN NEW.end_at <= NEW.start_at
BEGIN SELECT RAISE(ABORT, 'price_policies: end_at must be > start_at'); END;