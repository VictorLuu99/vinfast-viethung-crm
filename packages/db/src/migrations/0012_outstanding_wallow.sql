CREATE TABLE `customer_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`type` text NOT NULL,
	`url` text NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_doc_customer` ON `customer_documents` (`customer_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `customer_maintenance` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`scheduled_at` integer NOT NULL,
	`km` integer,
	`notes` text,
	`completed_at` integer,
	`completed_by` text,
	`task_generated_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_maint_customer` ON `customer_maintenance` (`customer_id`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `idx_maint_due` ON `customer_maintenance` (`completed_at`,`task_generated_at`,`scheduled_at`);--> statement-breakpoint
ALTER TABLE `customers` ADD `dob` integer;--> statement-breakpoint
ALTER TABLE `customers` ADD `address` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `email` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `segment` text DEFAULT 'normal' NOT NULL;