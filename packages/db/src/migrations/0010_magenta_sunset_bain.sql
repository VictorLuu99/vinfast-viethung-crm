CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`quote_id` text,
	`lead_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`assigned_sale_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`base_price` integer NOT NULL,
	`total_discount` integer DEFAULT 0 NOT NULL,
	`trade_in_value` integer DEFAULT 0 NOT NULL,
	`final_price` integer NOT NULL,
	`deposit_amount` integer DEFAULT 0 NOT NULL,
	`remaining_amount` integer DEFAULT 0 NOT NULL,
	`payment_method` text,
	`gift_items` text,
	`applied_policies` text,
	`vin` text,
	`notes` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`deposited_at` integer,
	`delivered_at` integer,
	`completed_at` integer,
	`cancelled_at` integer,
	`cancel_reason` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`quote_id`) REFERENCES `quotes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `vehicle_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_sale_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_code_unique` ON `orders` (`code`);--> statement-breakpoint
CREATE INDEX `idx_order_lead` ON `orders` (`lead_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_order_branch_status` ON `orders` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_order_sale_status` ON `orders` (`assigned_sale_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_order_status_created` ON `orders` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_order_quote` ON `orders` (`quote_id`) WHERE "orders"."quote_id" IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER trg_order_final_nonneg BEFORE INSERT ON orders
FOR EACH ROW WHEN NEW.final_price < 0 OR NEW.deposit_amount < 0 OR NEW.remaining_amount < 0
BEGIN SELECT RAISE(ABORT, 'orders: amounts must be >= 0'); END;
--> statement-breakpoint
CREATE TRIGGER trg_order_final_nonneg_upd BEFORE UPDATE ON orders
FOR EACH ROW WHEN NEW.final_price < 0 OR NEW.deposit_amount < 0 OR NEW.remaining_amount < 0
BEGIN SELECT RAISE(ABORT, 'orders: amounts must be >= 0'); END;