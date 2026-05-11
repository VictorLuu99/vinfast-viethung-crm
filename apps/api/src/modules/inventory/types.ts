import type { ItemType, InventoryReason } from '@crm/shared';
export type { ItemType, InventoryReason };

export interface ItemRef {
  itemType: ItemType;
  itemId: string;
}
