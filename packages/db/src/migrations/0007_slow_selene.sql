CREATE TABLE `accessories` (
	`id` text PRIMARY KEY NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`category` text,
	`base_price` integer NOT NULL,
	`description` text,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accessories_sku_unique` ON `accessories` (`sku`);--> statement-breakpoint
CREATE TABLE `inventory` (
	`item_type` text NOT NULL,
	`item_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`item_type`, `item_id`, `branch_id`),
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_inv_branch_type` ON `inventory` (`branch_id`,`item_type`);--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`item_type` text NOT NULL,
	`item_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`delta` integer NOT NULL,
	`reason` text NOT NULL,
	`ref_type` text,
	`ref_id` text,
	`user_id` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_mv_item_created` ON `inventory_movements` (`item_type`,`item_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_mv_branch_created` ON `inventory_movements` (`branch_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `inventory_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`from_branch_id` text NOT NULL,
	`to_branch_id` text NOT NULL,
	`item_type` text NOT NULL,
	`item_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`from_branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_xfer_from_created` ON `inventory_transfers` (`from_branch_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_xfer_to_created` ON `inventory_transfers` (`to_branch_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `vehicle_variants` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`color` text NOT NULL,
	`sku` text NOT NULL,
	`price_override` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`model_id`) REFERENCES `vehicle_models`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_variants_sku_unique` ON `vehicle_variants` (`sku`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_variant_model_color` ON `vehicle_variants` (`model_id`,`color`);--> statement-breakpoint
CREATE INDEX `idx_variant_model` ON `vehicle_variants` (`model_id`);--> statement-breakpoint
ALTER TABLE `vehicle_models` ADD `sku` text;--> statement-breakpoint
ALTER TABLE `vehicle_models` ADD `description` text;--> statement-breakpoint
CREATE UNIQUE INDEX `vehicle_models_sku_unique` ON `vehicle_models` (`sku`);
--> statement-breakpoint
-- Quantity must never be negative
CREATE TRIGGER trg_inv_qty_nonneg
BEFORE UPDATE OF quantity ON inventory
FOR EACH ROW WHEN NEW.quantity < 0
BEGIN SELECT RAISE(ABORT, 'inventory.quantity must be >= 0'); END;
--> statement-breakpoint
CREATE TRIGGER trg_inv_qty_nonneg_ins
BEFORE INSERT ON inventory
FOR EACH ROW WHEN NEW.quantity < 0
BEGIN SELECT RAISE(ABORT, 'inventory.quantity must be >= 0'); END;
--> statement-breakpoint
-- Movement delta cannot be zero
CREATE TRIGGER trg_mv_delta_nonzero
BEFORE INSERT ON inventory_movements
FOR EACH ROW WHEN NEW.delta = 0
BEGIN SELECT RAISE(ABORT, 'inventory_movements.delta must be != 0'); END;
--> statement-breakpoint
-- Transfer quantity > 0 and from != to
CREATE TRIGGER trg_xfer_validate
BEFORE INSERT ON inventory_transfers
FOR EACH ROW WHEN NEW.quantity <= 0 OR NEW.from_branch_id = NEW.to_branch_id
BEGIN SELECT RAISE(ABORT, 'inventory_transfers: quantity > 0 and from != to'); END;
--> statement-breakpoint
-- Backfill vehicle_models.sku from name (uppercase, dash-separated, common Vietnamese diacritics removed)
UPDATE vehicle_models SET sku = UPPER(
  REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    name,
    'à','a'),'á','a'),'ả','a'),'ã','a'),'ạ','a'),'ă','a'),'â','a'),
    'đ','d'),'è','e'),'é','e'),' ','-'),'_','-')
) WHERE sku IS NULL;
--> statement-breakpoint
-- Seed vehicle_variants for each distinct (vehicleModelId, color) found in lead_purchases.
-- SKU = <MODEL_SKU>-<COLOR_SLUG>. INSERT OR IGNORE makes it idempotent.
INSERT OR IGNORE INTO vehicle_variants (id, model_id, color, sku, price_override, sort_order, active, created_at, updated_at)
SELECT
  lower(hex(randomblob(13))) AS id,
  lp.vehicle_model_id,
  TRIM(lp.color) AS color,
  vm.sku || '-' || UPPER(REPLACE(REPLACE(TRIM(lp.color),' ','-'),'_','-')) AS sku,
  NULL AS price_override,
  0 AS sort_order,
  1 AS active,
  CAST(strftime('%s','now') AS INTEGER) * 1000 AS created_at,
  CAST(strftime('%s','now') AS INTEGER) * 1000 AS updated_at
FROM (
  SELECT DISTINCT vehicle_model_id, color FROM lead_purchases
  WHERE color IS NOT NULL AND TRIM(color) != ''
) lp
JOIN vehicle_models vm ON vm.id = lp.vehicle_model_id;