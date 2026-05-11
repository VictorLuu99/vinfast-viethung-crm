import { and, eq, inArray, lte, gte, or, isNull } from 'drizzle-orm';
import {
  pricePolicies,
  pricePolicyTargets,
  vehicleVariants,
  type PricePolicyRow,
  type PricePolicyInsert,
  type PricePolicyTargetInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createPricePoliciesRepo(db: AppDb) {
  return {
    async listPolicies(opts: { kind?: string; active?: boolean; branchId?: string | null }) {
      const conditions: any[] = [];
      if (opts.kind) conditions.push(eq(pricePolicies.kind, opts.kind));
      if (opts.active !== undefined) conditions.push(eq(pricePolicies.active, opts.active));
      // branch filter: if branchId provided, include null (global) + that specific branch
      if (opts.branchId !== undefined) {
        if (opts.branchId === null) {
          conditions.push(isNull(pricePolicies.branchId));
        } else {
          conditions.push(or(isNull(pricePolicies.branchId), eq(pricePolicies.branchId, opts.branchId)));
        }
      }
      return db.query.pricePolicies.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: pricePolicies.createdAt,
      });
    },

    async getPolicyById(id: string): Promise<PricePolicyRow | undefined> {
      return db.query.pricePolicies.findFirst({ where: eq(pricePolicies.id, id) });
    },

    async getTargets(policyId: string) {
      return db.query.pricePolicyTargets.findMany({
        where: eq(pricePolicyTargets.policyId, policyId),
      });
    },

    async getTargetsForPolicies(policyIds: string[]) {
      if (!policyIds.length) return [];
      return db.query.pricePolicyTargets.findMany({
        where: inArray(pricePolicyTargets.policyId, policyIds),
      });
    },

    async createPolicy(row: PricePolicyInsert): Promise<PricePolicyRow> {
      await db.insert(pricePolicies).values(row);
      const created = await db.query.pricePolicies.findFirst({ where: eq(pricePolicies.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async insertTargets(rows: PricePolicyTargetInsert[]): Promise<void> {
      if (!rows.length) return;
      await db.insert(pricePolicyTargets).values(rows);
    },

    async deleteTargets(policyId: string): Promise<void> {
      await db.delete(pricePolicyTargets).where(eq(pricePolicyTargets.policyId, policyId));
    },

    async updatePolicy(id: string, patch: Partial<PricePolicyInsert>): Promise<void> {
      await db.update(pricePolicies).set(patch).where(eq(pricePolicies.id, id));
    },

    async deletePolicy(id: string): Promise<void> {
      await db.delete(pricePolicies).where(eq(pricePolicies.id, id));
    },

    /** Find applicable policies: active + within date range + branch matches + target includes (variant or its parent model). */
    async listApplicable(variantId: string, branchId: string, at: number) {
      // 1. Find variant to get parent modelId
      const variant = await db.query.vehicleVariants.findFirst({
        where: eq(vehicleVariants.id, variantId),
      });
      if (!variant) return [];

      // 2. Find target rows that match variant or its parent model
      const targets = await db.query.pricePolicyTargets.findMany({
        where: or(
          and(
            eq(pricePolicyTargets.itemType, 'vehicle_variant'),
            eq(pricePolicyTargets.itemId, variantId),
          ),
          and(
            eq(pricePolicyTargets.itemType, 'vehicle_model'),
            eq(pricePolicyTargets.itemId, variant.modelId),
          ),
        ),
      });
      const policyIds = [...new Set(targets.map((t) => t.policyId))];
      if (!policyIds.length) return [];

      // 3. Fetch policies that match time + branch
      return db.query.pricePolicies.findMany({
        where: and(
          inArray(pricePolicies.id, policyIds),
          eq(pricePolicies.active, true),
          lte(pricePolicies.startAt, at),
          gte(pricePolicies.endAt, at),
          or(isNull(pricePolicies.branchId), eq(pricePolicies.branchId, branchId)),
        ),
      });
    },
  };
}
