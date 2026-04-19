export * as schema from './schema.js';

// Re-export specific tables for convenience
export {
  branches,
  users,
  leadSources,
  vehicleModels,
  customers,
  leads,
  leadVehicleInterests,
  leadActivities,
  leadPurchases,
  notificationLog,
  systemSettings,
  telegramSessions,
} from './schema.js';

import {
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
