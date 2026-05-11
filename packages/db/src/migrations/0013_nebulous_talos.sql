CREATE TABLE `kpi_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`period` text NOT NULL,
	`scope` text NOT NULL,
	`scope_id` text NOT NULL,
	`metric` text NOT NULL,
	`target_value` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_kpi` ON `kpi_targets` (`period`,`scope`,`scope_id`,`metric`);--> statement-breakpoint
CREATE INDEX `idx_kpi_period` ON `kpi_targets` (`period`);--> statement-breakpoint
CREATE TRIGGER trg_kpi_target_nonneg BEFORE INSERT ON kpi_targets
FOR EACH ROW WHEN NEW.target_value < 0
BEGIN SELECT RAISE(ABORT, 'kpi_targets: target_value must be >= 0'); END;--> statement-breakpoint
CREATE TRIGGER trg_kpi_target_nonneg_upd BEFORE UPDATE ON kpi_targets
FOR EACH ROW WHEN NEW.target_value < 0
BEGIN SELECT RAISE(ABORT, 'kpi_targets: target_value must be >= 0'); END;