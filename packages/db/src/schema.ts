import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

/* -------------------------------------------------------------------------
 * branches
 * ------------------------------------------------------------------------- */
export const branches = sqliteTable('branches', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address'),
  telegramGroupId: text('telegram_group_id'),
  /** Telegram Forum topic thread ID for this branch (used when group has Topics enabled) */
  telegramTopicId: integer('telegram_topic_id'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/* -------------------------------------------------------------------------
 * users
 * ------------------------------------------------------------------------- */
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(true),
    fullName: text('full_name').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(), // 'super_admin' | 'admin' | 'marketing' | 'sale'
    branchId: text('branch_id').references(() => branches.id),
    telegramChatId: text('telegram_chat_id'),
    telegramUsername: text('telegram_username'),
    phone: text('phone'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    isShow: integer('is_show', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxRole: index('idx_users_role').on(t.role),
    idxBranch: index('idx_users_branch').on(t.branchId),
    uniqTgChat: uniqueIndex('uniq_users_telegram_chat_id')
      .on(t.telegramChatId)
      .where(sql`${t.telegramChatId} IS NOT NULL`),
  }),
);

/* -------------------------------------------------------------------------
 * lead_sources
 * ------------------------------------------------------------------------- */
export const leadSources = sqliteTable('lead_sources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  icon: text('icon'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

/* -------------------------------------------------------------------------
 * vehicle_models
 * ------------------------------------------------------------------------- */
export const vehicleModels = sqliteTable('vehicle_models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category'),
  basePrice: integer('base_price'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

/* -------------------------------------------------------------------------
 * customers
 * ------------------------------------------------------------------------- */
export const customers = sqliteTable(
  'customers',
  {
    id: text('id').primaryKey(),
    phone: text('phone').notNull().unique(),
    fullName: text('full_name'),
    area: text('area'),
    notes: text('notes'),
    firstSeenAt: integer('first_seen_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
    totalLeads: integer('total_leads').notNull().default(0),
    hasPurchased: integer('has_purchased', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxPhone: index('idx_customers_phone').on(t.phone),
  }),
);

/* -------------------------------------------------------------------------
 * leads
 * ------------------------------------------------------------------------- */
export const leads = sqliteTable(
  'leads',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    branchId: text('branch_id').references(() => branches.id),
    assignedSaleId: text('assigned_sale_id').references(() => users.id),
    sourceId: text('source_id').references(() => leadSources.id),
    status: text('status').notNull(),
    priority: text('priority').notNull().default('warm'),
    receivedAt: integer('received_at').notNull(),
    assignedAt: integer('assigned_at'),
    acceptedAt: integer('accepted_at'),
    lastStatusAt: integer('last_status_at').notNull(),
    saleNote: text('sale_note'),
    adminNote: text('admin_note'),
    closedAt: integer('closed_at'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxSaleStatus: index('idx_leads_sale_status').on(t.assignedSaleId, t.status),
    idxBranchStatus: index('idx_leads_branch_status').on(t.branchId, t.status),
    idxLastStatus: index('idx_leads_last_status').on(t.lastStatusAt),
    idxPriorityStatus: index('idx_leads_priority_status').on(t.priority, t.status),
    idxCustomer: index('idx_leads_customer').on(t.customerId),
  }),
);

/* -------------------------------------------------------------------------
 * lead_vehicle_interests (N-N)
 * ------------------------------------------------------------------------- */
export const leadVehicleInterests = sqliteTable(
  'lead_vehicle_interests',
  {
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    vehicleModelId: text('vehicle_model_id')
      .notNull()
      .references(() => vehicleModels.id),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.leadId, t.vehicleModelId] }),
  }),
);

/* -------------------------------------------------------------------------
 * lead_activities
 * ------------------------------------------------------------------------- */
export const leadActivities = sqliteTable(
  'lead_activities',
  {
    id: text('id').primaryKey(),
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').notNull(),
    fromValue: text('from_value'), // JSON
    toValue: text('to_value'), // JSON
    content: text('content'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxLeadCreated: index('idx_activities_lead_created').on(t.leadId, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * lead_purchases
 * ------------------------------------------------------------------------- */
export const leadPurchases = sqliteTable('lead_purchases', {
  leadId: text('lead_id')
    .primaryKey()
    .references(() => leads.id, { onDelete: 'cascade' }),
  vehicleModelId: text('vehicle_model_id')
    .notNull()
    .references(() => vehicleModels.id),
  color: text('color'),
  salePrice: integer('sale_price').notNull(),
  paymentMethod: text('payment_method').notNull(),
  invoiceNumber: text('invoice_number'),
  purchasedAt: integer('purchased_at').notNull(),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: integer('created_at').notNull(),
});

/* -------------------------------------------------------------------------
 * notification_log (populated from sub-plan 2 onward, schema ready now)
 * ------------------------------------------------------------------------- */
export const notificationLog = sqliteTable(
  'notification_log',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    targetChatId: text('target_chat_id').notNull(),
    targetUserId: text('target_user_id').references(() => users.id),
    relatedLeadId: text('related_lead_id').references(() => leads.id),
    payload: text('payload').notNull(),
    /** Optional Telegram inline keyboard payload, JSON-encoded TelegramInlineKeyboard. Null = no keyboard. */
    replyMarkup: text('reply_markup'),
    /** Telegram Forum topic thread ID. Null = General topic or DM. */
    targetThreadId: integer('target_thread_id'),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    scheduledAt: integer('scheduled_at').notNull(),
    sentAt: integer('sent_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxDispatch: index('idx_notif_dispatch').on(t.status, t.scheduledAt),
    idxLeadType: index('idx_notif_lead_type').on(t.relatedLeadId, t.type, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * system_settings
 * ------------------------------------------------------------------------- */
export const systemSettings = sqliteTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/* -------------------------------------------------------------------------
 * telegram_sessions
 * ------------------------------------------------------------------------- */
export const telegramSessions = sqliteTable(
  'telegram_sessions',
  {
    chatId: text('chat_id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    stateKey: text('state_key').notNull(),
    stateData: text('state_data').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxExpires: index('idx_tg_sessions_expires').on(t.expiresAt),
  }),
);
