ALTER TABLE `leads` ADD `assigned_mkt_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `leads` ADD `shift` text DEFAULT 'day' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_leads_mkt` ON `leads` (`assigned_mkt_id`);