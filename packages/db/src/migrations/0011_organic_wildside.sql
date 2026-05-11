CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`due_at` integer NOT NULL,
	`assigned_to` text NOT NULL,
	`related_lead_id` text,
	`related_order_id` text,
	`related_customer_id` text,
	`branch_id` text,
	`notified_at` integer,
	`done_at` integer,
	`cancelled_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`related_lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`related_order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`related_customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_task_assignee_status` ON `tasks` (`assigned_to`,`status`,`due_at`);--> statement-breakpoint
CREATE INDEX `idx_task_branch_status` ON `tasks` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_task_due_pending` ON `tasks` (`status`,`due_at`);--> statement-breakpoint
CREATE INDEX `idx_task_lead` ON `tasks` (`related_lead_id`);--> statement-breakpoint
CREATE INDEX `idx_task_order` ON `tasks` (`related_order_id`);