export * as schema from './schema.js';

// Re-export specific tables for convenience
export {
  branches,
  users,
  leadSources,
  vehicleModels,
  customers,
  customerDocuments,
  customerMaintenance,
  leads,
  leadVehicleInterests,
  leadActivities,
  leadPurchases,
  notificationLog,
  systemSettings,
  telegramSessions,
  telegramUpdateDedup,
  pushSubscriptions,
  vehicleVariants,
  accessories,
  inventory,
  inventoryMovements,
  inventoryTransfers,
  pricePolicies,
  pricePolicyTargets,
  quotes,
  orders,
  tasks,
  kpiTargets,
} from './schema.js';
export type { PushSubscriptionRow } from './schema.js';

import type {
  branches as branchesTable,
  users as usersTable,
  leads as leadsTable,
  customers as customersTable,
  vehicleModels as vehicleModelsTable,
  telegramSessions as telegramSessionsTable,
} from './schema.js';

export type BranchRow = typeof branchesTable.$inferSelect;
export type BranchInsert = typeof branchesTable.$inferInsert;
export type UserRow = typeof usersTable.$inferSelect;
export type UserInsert = typeof usersTable.$inferInsert;
export type LeadRow = typeof leadsTable.$inferSelect;
export type LeadInsert = typeof leadsTable.$inferInsert;
export type CustomerRow = typeof customersTable.$inferSelect;
export type CustomerInsert = typeof customersTable.$inferInsert;
export type VehicleModelRow = typeof vehicleModelsTable.$inferSelect;
export type VehicleModelInsert = typeof vehicleModelsTable.$inferInsert;
export type TelegramSessionRow = typeof telegramSessionsTable.$inferSelect;
export type TelegramSessionInsert = typeof telegramSessionsTable.$inferInsert;

import type {
  vehicleVariants as vehicleVariantsTable,
  accessories as accessoriesTable,
  inventory as inventoryTable,
  inventoryMovements as inventoryMovementsTable,
  inventoryTransfers as inventoryTransfersTable,
  pricePolicies as pricePoliciesTable,
  pricePolicyTargets as pricePolicyTargetsTable,
  quotes as quotesTable,
  orders as ordersTable,
  tasks as tasksTable,
  customerDocuments as customerDocumentsTable,
  customerMaintenance as customerMaintenanceTable,
  kpiTargets as kpiTargetsTable,
} from './schema.js';

export type VehicleVariantRow = typeof vehicleVariantsTable.$inferSelect;
export type VehicleVariantInsert = typeof vehicleVariantsTable.$inferInsert;
export type AccessoryRow = typeof accessoriesTable.$inferSelect;
export type AccessoryInsert = typeof accessoriesTable.$inferInsert;
export type InventoryRow = typeof inventoryTable.$inferSelect;
export type InventoryInsert = typeof inventoryTable.$inferInsert;
export type InventoryMovementRow = typeof inventoryMovementsTable.$inferSelect;
export type InventoryMovementInsert = typeof inventoryMovementsTable.$inferInsert;
export type InventoryTransferRow = typeof inventoryTransfersTable.$inferSelect;
export type InventoryTransferInsert = typeof inventoryTransfersTable.$inferInsert;
export type PricePolicyRow = typeof pricePoliciesTable.$inferSelect;
export type PricePolicyInsert = typeof pricePoliciesTable.$inferInsert;
export type PricePolicyTargetRow = typeof pricePolicyTargetsTable.$inferSelect;
export type PricePolicyTargetInsert = typeof pricePolicyTargetsTable.$inferInsert;
export type QuoteRow = typeof quotesTable.$inferSelect;
export type QuoteInsert = typeof quotesTable.$inferInsert;
export type OrderRow = typeof ordersTable.$inferSelect;
export type OrderInsert = typeof ordersTable.$inferInsert;
export type TaskRow = typeof tasksTable.$inferSelect;
export type TaskInsert = typeof tasksTable.$inferInsert;
export type CustomerDocumentRow = typeof customerDocumentsTable.$inferSelect;
export type CustomerDocumentInsert = typeof customerDocumentsTable.$inferInsert;
export type CustomerMaintenanceRow = typeof customerMaintenanceTable.$inferSelect;
export type CustomerMaintenanceInsert = typeof customerMaintenanceTable.$inferInsert;
export type KpiTargetRow = typeof kpiTargetsTable.$inferSelect;
export type KpiTargetInsert = typeof kpiTargetsTable.$inferInsert;
