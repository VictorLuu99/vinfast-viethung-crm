export const ROLES = ['super_admin', 'admin', 'marketing', 'sale'] as const;
export type Role = (typeof ROLES)[number];

// 12 persisted statuses + 'stale' is computed only, not stored.
export const LEAD_STATUSES = [
  'uncontacted',
  'new',
  'no_answer',
  'considering',
  'visited',
  'closing',
  'installment',
  'deposit',
  'waiting_stock',
  'purchased',
  'lost',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const TERMINAL_STATUSES: readonly LeadStatus[] = ['purchased', 'lost'] as const;

/** Hot-3d cron excludes these in-progress statuses so it does not escalate deals already moving. */
export const HOT_EXCLUDED_STATUSES: readonly LeadStatus[] = [
  'purchased',
  'lost',
  'closing',
  'deposit',
  'installment',
] as const;

export const PRIORITIES = ['hot', 'warm', 'cold'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SHIFTS = ['day', 'night'] as const;
export type Shift = (typeof SHIFTS)[number];

export const PAYMENT_METHODS = ['cash', 'installment'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ACTIVITY_TYPES = [
  'created',
  'assigned',
  'accepted',
  'status_changed',
  'priority_changed',
  'sale_note_added',
  'admin_note_added',
  'reassigned',
  'merged',
  'telegram_sent',
  'mkt_assigned',
  'shift_changed',
  'info_updated',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const LEAD_SOURCE_IDS = [
  'fb_ads',
  'comment_fb',
  'inbox_fb',
  'zalo',
  'call_in',
  'website',
  'referral',
  'tiktok',
  'event',
  'old_customer',
  'carry_over',
] as const;

export const ITEM_TYPES = ['vehicle_variant', 'accessory'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const INVENTORY_REASONS = [
  'manual_in',
  'manual_out',
  'transfer_in',
  'transfer_out',
  'sale',
  'adjustment',
] as const;
export type InventoryReason = (typeof INVENTORY_REASONS)[number];
