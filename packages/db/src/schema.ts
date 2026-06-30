import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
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
    mustChangePassword: integer('must_change_password', { mode: 'boolean' })
      .notNull()
      .default(true),
    fullName: text('full_name').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(), // 'super_admin' | 'admin' | 'marketing' | 'sale'
    branchId: text('branch_id').references(() => branches.id),
    telegramChatId: text('telegram_chat_id'),
    telegramUsername: text('telegram_username'),
    phone: text('phone'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    isShow: integer('is_show', { mode: 'boolean' }).notNull().default(true),
    pushEnabled: integer('push_enabled', { mode: 'boolean' }).notNull().default(true),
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
  sku: text('sku').unique(), // NEW — backfilled from name
  description: text('description'), // NEW
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

/* -------------------------------------------------------------------------
 * vehicle_variants
 * ------------------------------------------------------------------------- */
export const vehicleVariants = sqliteTable(
  'vehicle_variants',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id')
      .notNull()
      .references(() => vehicleModels.id),
    color: text('color').notNull(),
    sku: text('sku').notNull().unique(),
    priceOverride: integer('price_override'),
    sortOrder: integer('sort_order').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    uniqVariant: uniqueIndex('uniq_variant_model_color').on(t.modelId, t.color),
    idxVariantModel: index('idx_variant_model').on(t.modelId),
  }),
);

/* -------------------------------------------------------------------------
 * accessories
 * ------------------------------------------------------------------------- */
export const accessories = sqliteTable('accessories', {
  id: text('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category'),
  basePrice: integer('base_price').notNull(),
  description: text('description'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/* -------------------------------------------------------------------------
 * inventory (polymorphic)
 * NOTE: CHECK (quantity >= 0) is added in the SQL migration (T2).
 * ------------------------------------------------------------------------- */
export const inventory = sqliteTable(
  'inventory',
  {
    itemType: text('item_type').notNull(), // 'vehicle_variant' | 'accessory'
    itemId: text('item_id').notNull(),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    quantity: integer('quantity').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.itemType, t.itemId, t.branchId] }),
    idxBranchType: index('idx_inv_branch_type').on(t.branchId, t.itemType),
  }),
);

/* -------------------------------------------------------------------------
 * inventory_movements
 * ------------------------------------------------------------------------- */
export const inventoryMovements = sqliteTable(
  'inventory_movements',
  {
    id: text('id').primaryKey(),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    refType: text('ref_type'),
    refId: text('ref_id'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    note: text('note'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxMvItemCreated: index('idx_mv_item_created').on(t.itemType, t.itemId, t.createdAt),
    idxMvBranchCreated: index('idx_mv_branch_created').on(t.branchId, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * inventory_transfers
 * ------------------------------------------------------------------------- */
export const inventoryTransfers = sqliteTable(
  'inventory_transfers',
  {
    id: text('id').primaryKey(),
    fromBranchId: text('from_branch_id')
      .notNull()
      .references(() => branches.id),
    toBranchId: text('to_branch_id')
      .notNull()
      .references(() => branches.id),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    quantity: integer('quantity').notNull(),
    note: text('note'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxXferFromCreated: index('idx_xfer_from_created').on(t.fromBranchId, t.createdAt),
    idxXferToCreated: index('idx_xfer_to_created').on(t.toBranchId, t.createdAt),
  }),
);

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
    // C2 extended fields
    dob: integer('dob'),
    address: text('address'),
    email: text('email'),
    segment: text('segment').notNull().default('normal'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxPhone: index('idx_customers_phone').on(t.phone),
  }),
);

/* -------------------------------------------------------------------------
 * customer_documents
 * ------------------------------------------------------------------------- */
export const customerDocuments = sqliteTable(
  'customer_documents',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'cmnd' | 'contract' | 'other'
    url: text('url').notNull(),
    note: text('note'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxDocCustomer: index('idx_doc_customer').on(t.customerId, t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * customer_maintenance
 * ------------------------------------------------------------------------- */
export const customerMaintenance = sqliteTable(
  'customer_maintenance',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    scheduledAt: integer('scheduled_at').notNull(),
    km: integer('km'),
    notes: text('notes'),
    completedAt: integer('completed_at'),
    completedBy: text('completed_by').references(() => users.id),
    taskGeneratedAt: integer('task_generated_at'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxMaintCustomer: index('idx_maint_customer').on(t.customerId, t.scheduledAt),
    idxMaintDue: index('idx_maint_due').on(t.completedAt, t.taskGeneratedAt, t.scheduledAt),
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
    /** MKT phụ trách lead (cột "MKT PHỤ TRÁCH"). FK user role=marketing. Khác coordinatorName (text lịch sử). */
    assignedMktId: text('assigned_mkt_id').references(() => users.id),
    sourceId: text('source_id').references(() => leadSources.id),
    status: text('status').notNull(),
    /** Ca tiếp nhận lead: 'day' (ca ngày) | 'night' (ca tối). Dữ liệu cũ mặc định 'day'. */
    shift: text('shift').notNull().default('day'),
    priority: text('priority').notNull().default('warm'),
    receivedAt: integer('received_at').notNull(),
    assignedAt: integer('assigned_at'),
    acceptedAt: integer('accepted_at'),
    lastStatusAt: integer('last_status_at').notNull(),
    saleNote: text('sale_note'),
    adminNote: text('admin_note'),
    /** Người MKT/điều phối đã phân bổ lead (cột "PHÂN CÔNG" trong bảng tính). Chỉ là nhãn text. */
    coordinatorName: text('coordinator_name'),
    /** Xe quan tâm dạng free-text không khớp danh mục xe (cột "XE QUAN TÂM"). */
    vehicleNote: text('vehicle_note'),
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
    idxMkt: index('idx_leads_mkt').on(t.assignedMktId),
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
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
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

/* -------------------------------------------------------------------------
 * telegram_update_dedup
 *
 * Persistent dedup of incoming Telegram update_id values. The webhook insert
 * uses ON CONFLICT DO NOTHING so a duplicate update_id (from Telegram retries
 * or cross-isolate reprocessing on Workers) is a no-op instead of re-running
 * the handler and firing duplicate notifications.
 * ------------------------------------------------------------------------- */
export const telegramUpdateDedup = sqliteTable(
  'telegram_update_dedup',
  {
    updateId: integer('update_id').primaryKey(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxCreated: index('idx_tg_dedup_created').on(t.createdAt),
  }),
);

/* -------------------------------------------------------------------------
 * push_subscriptions
 * One row per (user, device). endpoint is globally unique; on conflict the
 * row is overwritten — last writer wins (handles shared devices).
 * ------------------------------------------------------------------------- */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dhKey: text('p256dh_key').notNull(),
    authKey: text('auth_key').notNull(),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
  },
  (t) => ({
    idxUser: index('idx_push_subs_user').on(t.userId),
  }),
);

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;

/* -------------------------------------------------------------------------
 * price_policies
 * One policy = one promotional rule (discount / gift bundle / trade-in).
 * payload is JSON validated by Zod per kind. Targets stored separately.
 * ------------------------------------------------------------------------- */
export const pricePolicies = sqliteTable(
  'price_policies',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    kind: text('kind').notNull(), // 'discount' | 'gift_bundle' | 'trade_in'
    payload: text('payload').notNull(), // JSON
    startAt: integer('start_at').notNull(),
    endAt: integer('end_at').notNull(),
    branchId: text('branch_id').references(() => branches.id), // null = global
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxPpActiveDates: index('idx_pp_active_dates').on(t.active, t.startAt, t.endAt),
    idxPpBranch: index('idx_pp_branch').on(t.branchId),
  }),
);

export const pricePolicyTargets = sqliteTable(
  'price_policy_targets',
  {
    policyId: text('policy_id')
      .notNull()
      .references(() => pricePolicies.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(), // 'vehicle_model' | 'vehicle_variant'
    itemId: text('item_id').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.policyId, t.itemType, t.itemId] }),
    idxPptItem: index('idx_ppt_item').on(t.itemType, t.itemId),
  }),
);

/* -------------------------------------------------------------------------
 * quotes (Báo giá)
 * Snapshot pricing: stores variantId reference + frozen base/discount/final
 * + applied policies as JSON. 1 lead can have multiple quotes (history).
 * Status workflow: draft → sent → accepted | rejected | expired (cron).
 * ------------------------------------------------------------------------- */
export const quotes = sqliteTable(
  'quotes',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(), // 'BG-CS1-AB12CD'
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id),
    variantId: text('variant_id')
      .notNull()
      .references(() => vehicleVariants.id),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    status: text('status').notNull().default('draft'),
    basePrice: integer('base_price').notNull(),
    totalDiscount: integer('total_discount').notNull().default(0),
    tradeInValue: integer('trade_in_value').notNull().default(0),
    finalPrice: integer('final_price').notNull(),
    giftItems: text('gift_items'), // JSON
    appliedPolicies: text('applied_policies'), // JSON
    notes: text('notes'),
    validUntil: integer('valid_until').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    sentAt: integer('sent_at'),
    decidedAt: integer('decided_at'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxQuoteLead: index('idx_quote_lead').on(t.leadId, t.createdAt),
    idxQuoteBranchStatus: index('idx_quote_branch_status').on(t.branchId, t.status),
    idxQuoteExpire: index('idx_quote_expire').on(t.status, t.validUntil),
    idxQuoteCreator: index('idx_quote_creator').on(t.createdBy),
  }),
);

/* -------------------------------------------------------------------------
 * orders (Đơn hàng)
 * Replaces lead_purchases for new workflow. Snapshot pricing (copied from
 * quote or computed fresh). Status: draft → deposited → delivered → completed
 * + cancelled from draft/deposited.
 * NOTE: CHECK triggers (non-negative amounts) are added in SQL migration.
 * ------------------------------------------------------------------------- */
export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(), // 'DH-CS1-AB12CD'
    quoteId: text('quote_id').references(() => quotes.id), // nullable
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    variantId: text('variant_id')
      .notNull()
      .references(() => vehicleVariants.id),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    assignedSaleId: text('assigned_sale_id')
      .notNull()
      .references(() => users.id),

    status: text('status').notNull().default('draft'), // 'draft'|'deposited'|'delivered'|'completed'|'cancelled'

    // pricing snapshot
    basePrice: integer('base_price').notNull(),
    totalDiscount: integer('total_discount').notNull().default(0),
    tradeInValue: integer('trade_in_value').notNull().default(0),
    finalPrice: integer('final_price').notNull(),
    depositAmount: integer('deposit_amount').notNull().default(0),
    remainingAmount: integer('remaining_amount').notNull().default(0),
    paymentMethod: text('payment_method'), // 'cash'|'transfer'|'installment' (free text snapshot)

    giftItems: text('gift_items'), // JSON snapshot
    appliedPolicies: text('applied_policies'), // JSON snapshot
    vin: text('vin'), // entered on delivered
    notes: text('notes'),

    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    depositedAt: integer('deposited_at'),
    deliveredAt: integer('delivered_at'),
    completedAt: integer('completed_at'),
    cancelledAt: integer('cancelled_at'),
    cancelReason: text('cancel_reason'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxOrderLead: index('idx_order_lead').on(t.leadId, t.createdAt),
    idxOrderBranchStatus: index('idx_order_branch_status').on(t.branchId, t.status),
    idxOrderSaleStatus: index('idx_order_sale_status').on(t.assignedSaleId, t.status),
    idxOrderStatusCreated: index('idx_order_status_created').on(t.status, t.createdAt),
    uniqOrderQuote: uniqueIndex('uniq_order_quote')
      .on(t.quoteId)
      .where(sql`${t.quoteId} IS NOT NULL`),
  }),
);

/* -------------------------------------------------------------------------
 * tasks (Hoạt động)
 * type: 'call' | 'test_drive' | 'delivery' | 'follow_up' | 'other'
 * status: 'pending' | 'done' | 'overdue' | 'cancelled'
 * Cron: mark overdue + enqueue 1h reminders.
 * ------------------------------------------------------------------------- */
/* -------------------------------------------------------------------------
 * kpi_targets
 * NOTE: CHECK triggers (non-negative target_value) are added in SQL migration.
 * ------------------------------------------------------------------------- */
export const kpiTargets = sqliteTable(
  'kpi_targets',
  {
    id: text('id').primaryKey(),
    period: text('period').notNull(), // 'YYYY-MM'
    scope: text('scope').notNull(), // 'sale' | 'branch'
    scopeId: text('scope_id').notNull(), // user_id or branch_id
    metric: text('metric').notNull(), // 'orders_count' | 'revenue'
    targetValue: integer('target_value').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    uniqKpi: uniqueIndex('uniq_kpi').on(t.period, t.scope, t.scopeId, t.metric),
    idxKpiPeriod: index('idx_kpi_period').on(t.period),
  }),
);

/* -------------------------------------------------------------------------
 * tasks (Hoạt động)
 * type: 'call' | 'test_drive' | 'delivery' | 'follow_up' | 'other'
 * status: 'pending' | 'done' | 'overdue' | 'cancelled'
 * Cron: mark overdue + enqueue 1h reminders.
 * ------------------------------------------------------------------------- */
export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(), // 'call' | 'test_drive' | 'delivery' | 'follow_up' | 'other'
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull().default('pending'), // 'pending' | 'done' | 'overdue' | 'cancelled'
    dueAt: integer('due_at').notNull(),
    assignedTo: text('assigned_to')
      .notNull()
      .references(() => users.id),
    relatedLeadId: text('related_lead_id').references(() => leads.id),
    relatedOrderId: text('related_order_id').references(() => orders.id),
    relatedCustomerId: text('related_customer_id').references(() => customers.id),
    branchId: text('branch_id').references(() => branches.id), // snapshot from assignee at create
    notifiedAt: integer('notified_at'), // when 1h reminder was enqueued
    doneAt: integer('done_at'),
    cancelledAt: integer('cancelled_at'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxTaskAssigneeStatus: index('idx_task_assignee_status').on(t.assignedTo, t.status, t.dueAt),
    idxTaskBranchStatus: index('idx_task_branch_status').on(t.branchId, t.status),
    idxTaskDuePending: index('idx_task_due_pending').on(t.status, t.dueAt),
    idxTaskLead: index('idx_task_lead').on(t.relatedLeadId),
    idxTaskOrder: index('idx_task_order').on(t.relatedOrderId),
  }),
);
