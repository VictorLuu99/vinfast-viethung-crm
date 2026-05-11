import { and, eq, sql, inArray, desc } from 'drizzle-orm';
import {
  inventory,
  inventoryMovements,
  inventoryTransfers,
  vehicleVariants,
  accessories,
  type InventoryRow,
  type InventoryMovementInsert,
  type InventoryTransferInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { ItemType } from '@crm/shared';

export function createInventoryRepo(db: AppDb) {
  return {
    async getRow(itemType: ItemType, itemId: string, branchId: string): Promise<InventoryRow | undefined> {
      return db.query.inventory.findFirst({
        where: and(
          eq(inventory.itemType, itemType),
          eq(inventory.itemId, itemId),
          eq(inventory.branchId, branchId),
        ),
      });
    },

    /** Atomic conditional UPDATE preventing negative quantity. Returns true if 1 row updated. */
    async tryDecrement(
      itemType: ItemType,
      itemId: string,
      branchId: string,
      qty: number,
      now: number,
    ): Promise<boolean> {
      const result = await db.run(sql`
        UPDATE inventory SET quantity = quantity - ${qty}, updated_at = ${now}
        WHERE item_type = ${itemType} AND item_id = ${itemId} AND branch_id = ${branchId}
          AND quantity >= ${qty}
      `);
      const changes = (result as any)?.meta?.changes ?? (result as any)?.changes ?? 0;
      return changes === 1;
    },

    /** Upsert that increments, creating row if missing. */
    async upsertIncrement(
      itemType: ItemType,
      itemId: string,
      branchId: string,
      qty: number,
      now: number,
    ): Promise<void> {
      await db.run(sql`
        INSERT INTO inventory (item_type, item_id, branch_id, quantity, updated_at)
        VALUES (${itemType}, ${itemId}, ${branchId}, ${qty}, ${now})
        ON CONFLICT(item_type, item_id, branch_id)
        DO UPDATE SET quantity = quantity + ${qty}, updated_at = ${now}
      `);
    },

    async insertMovement(row: InventoryMovementInsert): Promise<void> {
      await db.insert(inventoryMovements).values(row);
    },

    async insertTransfer(row: InventoryTransferInsert): Promise<void> {
      await db.insert(inventoryTransfers).values(row);
    },

    async itemExists(itemType: ItemType, itemId: string): Promise<boolean> {
      if (itemType === 'vehicle_variant') {
        const r = await db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, itemId) });
        return !!r;
      }
      const r = await db.query.accessories.findFirst({ where: eq(accessories.id, itemId) });
      return !!r;
    },

    async listJoined(opts: {
      branchId?: string;
      itemType?: ItemType;
      q?: string;
      lowStockThreshold?: number;
    }) {
      const conditions: any[] = [];
      if (opts.branchId) conditions.push(eq(inventory.branchId, opts.branchId));
      if (opts.itemType) conditions.push(eq(inventory.itemType, opts.itemType));
      if (opts.lowStockThreshold !== undefined)
        conditions.push(sql`quantity <= ${opts.lowStockThreshold}`);

      const rows = await db.query.inventory.findMany({
        where: conditions.length ? and(...conditions) : undefined,
      });

      const variantIds = rows.filter((r) => r.itemType === 'vehicle_variant').map((r) => r.itemId);
      const accIds = rows.filter((r) => r.itemType === 'accessory').map((r) => r.itemId);

      const variants = variantIds.length
        ? await db.query.vehicleVariants.findMany({ where: inArray(vehicleVariants.id, variantIds) })
        : [];
      const accs = accIds.length
        ? await db.query.accessories.findMany({ where: inArray(accessories.id, accIds) })
        : [];

      const variantById = new Map(variants.map((v) => [v.id, v]));
      const accById = new Map(accs.map((a) => [a.id, a]));

      let enriched = rows.map((r) => {
        if (r.itemType === 'vehicle_variant') {
          const v = variantById.get(r.itemId);
          return {
            ...r,
            sku: v?.sku ?? null,
            name: v ? v.color : null,
            modelId: v?.modelId ?? null,
          };
        }
        const a = accById.get(r.itemId);
        return { ...r, sku: a?.sku ?? null, name: a?.name ?? null, modelId: null as string | null };
      });

      if (opts.q && opts.q.trim()) {
        const term = opts.q.trim().toLowerCase();
        enriched = enriched.filter(
          (r) => r.sku?.toLowerCase().includes(term) || r.name?.toLowerCase().includes(term),
        );
      }
      return enriched;
    },

    async listMovements(opts: {
      branchId?: string; itemType?: ItemType; itemId?: string; reason?: string;
      dateFrom?: number; dateTo?: number;
    }) {
      const conditions: any[] = [];
      if (opts.branchId) conditions.push(eq(inventoryMovements.branchId, opts.branchId));
      if (opts.itemType) conditions.push(eq(inventoryMovements.itemType, opts.itemType));
      if (opts.itemId) conditions.push(eq(inventoryMovements.itemId, opts.itemId));
      if (opts.reason) conditions.push(eq(inventoryMovements.reason, opts.reason));
      if (opts.dateFrom !== undefined) conditions.push(sql`${inventoryMovements.createdAt} >= ${opts.dateFrom}`);
      if (opts.dateTo !== undefined) conditions.push(sql`${inventoryMovements.createdAt} <= ${opts.dateTo}`);
      return db.query.inventoryMovements.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [desc(inventoryMovements.createdAt)],
        limit: 500,
      });
    },

    async listTransfers(opts: { branchId?: string; dateFrom?: number; dateTo?: number }) {
      const conditions: any[] = [];
      if (opts.branchId) {
        conditions.push(sql`(${inventoryTransfers.fromBranchId} = ${opts.branchId} OR ${inventoryTransfers.toBranchId} = ${opts.branchId})`);
      }
      if (opts.dateFrom !== undefined) conditions.push(sql`${inventoryTransfers.createdAt} >= ${opts.dateFrom}`);
      if (opts.dateTo !== undefined) conditions.push(sql`${inventoryTransfers.createdAt} <= ${opts.dateTo}`);
      return db.query.inventoryTransfers.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [desc(inventoryTransfers.createdAt)],
        limit: 500,
      });
    },

    /** Sum quantity across all branches for an item. Used by catalog delete to decide hard vs soft. */
    async getInventoryTotal(itemType: ItemType, itemId: string): Promise<number> {
      const result = await db
        .select({ total: sql<number>`COALESCE(SUM(${inventory.quantity}), 0)` })
        .from(inventory)
        .where(and(eq(inventory.itemType, itemType), eq(inventory.itemId, itemId)));
      return Number(result[0]?.total ?? 0);
    },
  };
}
