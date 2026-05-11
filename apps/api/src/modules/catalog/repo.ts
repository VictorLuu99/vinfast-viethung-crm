import { eq, and, or, like, sql } from 'drizzle-orm';
import {
  vehicleModels, vehicleVariants, accessories, inventory,
  type VehicleModelRow, type VehicleModelInsert,
  type VehicleVariantRow, type VehicleVariantInsert,
  type AccessoryRow, type AccessoryInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createCatalogRepo(db: AppDb) {
  return {
    async listVehicleModels(): Promise<VehicleModelRow[]> {
      return db.select().from(vehicleModels).orderBy(vehicleModels.sortOrder);
    },

    async getVehicleModelById(id: string): Promise<VehicleModelRow | undefined> {
      return db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, id) });
    },

    async getVehicleModelByName(name: string): Promise<VehicleModelRow | undefined> {
      return db.query.vehicleModels.findFirst({ where: eq(vehicleModels.name, name) });
    },

    async createVehicleModel(row: VehicleModelInsert): Promise<VehicleModelRow> {
      await db.insert(vehicleModels).values(row);
      const created = await db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async updateVehicleModel(id: string, patch: Partial<VehicleModelInsert>): Promise<void> {
      await db.update(vehicleModels).set(patch).where(eq(vehicleModels.id, id));
    },

    async listVariantsByModel(modelId: string) {
      return db.query.vehicleVariants.findMany({
        where: eq(vehicleVariants.modelId, modelId),
        orderBy: vehicleVariants.sortOrder,
      });
    },
    async listAllVariants() {
      return db.query.vehicleVariants.findMany({ orderBy: vehicleVariants.sortOrder });
    },
    async getVariantById(id: string) {
      return db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, id) });
    },
    async getVariantBySku(sku: string) {
      return db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.sku, sku) });
    },
    async getVariantByModelColor(modelId: string, color: string) {
      return db.query.vehicleVariants.findFirst({
        where: and(eq(vehicleVariants.modelId, modelId), eq(vehicleVariants.color, color)),
      });
    },
    async createVariant(row: VehicleVariantInsert): Promise<VehicleVariantRow> {
      await db.insert(vehicleVariants).values(row);
      const created = await db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async updateVariant(id: string, patch: Partial<VehicleVariantInsert>): Promise<void> {
      await db.update(vehicleVariants).set(patch).where(eq(vehicleVariants.id, id));
    },
    async deleteVariant(id: string): Promise<void> {
      await db.delete(vehicleVariants).where(eq(vehicleVariants.id, id));
    },
    async listAccessories(opts: { active?: boolean; q?: string } = {}) {
      const conditions = [];
      if (opts.active !== undefined) conditions.push(eq(accessories.active, opts.active));
      if (opts.q && opts.q.trim()) {
        const term = `%${opts.q.trim()}%`;
        conditions.push(or(like(accessories.name, term), like(accessories.sku, term)));
      }
      return db.query.accessories.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: accessories.sortOrder,
      });
    },
    async getAccessoryById(id: string) {
      return db.query.accessories.findFirst({ where: eq(accessories.id, id) });
    },
    async getAccessoryBySku(sku: string) {
      return db.query.accessories.findFirst({ where: eq(accessories.sku, sku) });
    },
    async createAccessory(row: AccessoryInsert): Promise<AccessoryRow> {
      await db.insert(accessories).values(row);
      const created = await db.query.accessories.findFirst({ where: eq(accessories.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async updateAccessory(id: string, patch: Partial<AccessoryInsert>): Promise<void> {
      await db.update(accessories).set(patch).where(eq(accessories.id, id));
    },
    async deleteAccessory(id: string): Promise<void> {
      await db.delete(accessories).where(eq(accessories.id, id));
    },

    async getInventoryTotal(itemType: 'vehicle_variant' | 'accessory', itemId: string): Promise<number> {
      const result = await db
        .select({ total: sql<number>`COALESCE(SUM(${inventory.quantity}), 0)` })
        .from(inventory)
        .where(and(eq(inventory.itemType, itemType), eq(inventory.itemId, itemId)));
      return Number(result[0]?.total ?? 0);
    },
  };
}
