CREATE TABLE `quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`lead_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`base_price` integer NOT NULL,
	`total_discount` integer DEFAULT 0 NOT NULL,
	`trade_in_value` integer DEFAULT 0 NOT NULL,
	`final_price` integer NOT NULL,
	`gift_items` text,
	`applied_policies` text,
	`notes` text,
	`valid_until` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	`decided_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quotes_code_unique` ON `quotes` (`code`);--> statement-breakpoint
CREATE INDEX `idx_quote_lead` ON `quotes` (`lead_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_quote_branch_status` ON `quotes` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_quote_expire` ON `quotes` (`status`,`valid_until`);--> statement-breakpoint
CREATE INDEX `idx_quote_creator` ON `quotes` (`created_by`);
--> statement-breakpoint
CREATE TRIGGER trg_quote_final_nonneg BEFORE INSERT ON quotes
FOR EACH ROW WHEN NEW.final_price < 0
BEGIN SELECT RAISE(ABORT, 'quotes: final_price must be >= 0'); END;
--> statement-breakpoint
CREATE TRIGGER trg_quote_final_nonneg_upd BEFORE UPDATE OF final_price ON quotes
FOR EACH ROW WHEN NEW.final_price < 0
BEGIN SELECT RAISE(ABORT, 'quotes: final_price must be >= 0'); END;