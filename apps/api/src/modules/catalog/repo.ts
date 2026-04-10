import { eq } from 'drizzle-orm';
import { vehicleModels, type VehicleModelRow, type VehicleModelInsert } from '@crm/db';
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
  };
}
