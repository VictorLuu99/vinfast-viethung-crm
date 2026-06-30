import { describe, it, expect } from 'vitest';
import {
  canViewLead,
  canEditLeadInfo,
  canChangeStatus,
  canClosePurchase,
  canAssign,
} from '../../modules/leads/access.js';

const superAdmin = {
  id: 'u-super',
  username: 'ceo',
  role: 'super_admin' as const,
  branchId: null,
  mustChangePassword: false,
};
const marketing = {
  id: 'u-mkt',
  username: 'mkt',
  role: 'marketing' as const,
  branchId: null,
  mustChangePassword: false,
};
const adminCs1 = {
  id: 'u-admin1',
  username: 'a1',
  role: 'admin' as const,
  branchId: 'cs1',
  mustChangePassword: false,
};
const adminCs2 = {
  id: 'u-admin2',
  username: 'a2',
  role: 'admin' as const,
  branchId: 'cs2',
  mustChangePassword: false,
};
const saleCs1A = {
  id: 'u-sale-1a',
  username: 's1a',
  role: 'sale' as const,
  branchId: 'cs1',
  mustChangePassword: false,
};
const saleCs1B = {
  id: 'u-sale-1b',
  username: 's1b',
  role: 'sale' as const,
  branchId: 'cs1',
  mustChangePassword: false,
};

const leadCs1OwnedBySale1A = {
  branchId: 'cs1',
  assignedSaleId: 'u-sale-1a',
};
const leadCs2Unassigned = {
  branchId: 'cs2',
  assignedSaleId: null,
};

describe('leads access', () => {
  describe('canViewLead', () => {
    it('super_admin sees all', () => {
      expect(canViewLead(superAdmin, leadCs1OwnedBySale1A)).toBe(true);
      expect(canViewLead(superAdmin, leadCs2Unassigned)).toBe(true);
    });
    it('marketing sees all', () => {
      expect(canViewLead(marketing, leadCs1OwnedBySale1A)).toBe(true);
    });
    it('admin sees all (read full across branches)', () => {
      expect(canViewLead(adminCs1, leadCs2Unassigned)).toBe(true);
    });
    it('sale sees only own leads', () => {
      expect(canViewLead(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canViewLead(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
      expect(canViewLead(saleCs1A, leadCs2Unassigned)).toBe(false);
    });
  });

  describe('canEditLeadInfo', () => {
    it('super_admin and marketing can edit any lead', () => {
      expect(canEditLeadInfo(superAdmin, leadCs2Unassigned)).toBe(true);
      expect(canEditLeadInfo(marketing, leadCs2Unassigned)).toBe(true);
    });
    it('admin can edit only own branch leads', () => {
      expect(canEditLeadInfo(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canEditLeadInfo(adminCs1, leadCs2Unassigned)).toBe(false);
      expect(canEditLeadInfo(adminCs2, leadCs1OwnedBySale1A)).toBe(false);
    });
    it('sale can edit info on own leads only', () => {
      expect(canEditLeadInfo(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canEditLeadInfo(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
      expect(canEditLeadInfo(saleCs1A, leadCs2Unassigned)).toBe(false);
    });
  });

  describe('canChangeStatus', () => {
    it('sale can change status only on own leads', () => {
      expect(canChangeStatus(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canChangeStatus(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
    });
    it('admin can change status within own branch', () => {
      expect(canChangeStatus(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canChangeStatus(adminCs1, leadCs2Unassigned)).toBe(false);
    });
    it('marketing can change status on any lead (toàn quyền)', () => {
      expect(canChangeStatus(marketing, leadCs1OwnedBySale1A)).toBe(true);
      expect(canChangeStatus(marketing, leadCs2Unassigned)).toBe(true);
    });
  });

  describe('canClosePurchase', () => {
    it('sale (own), admin (own branch), super_admin, or marketing (any)', () => {
      expect(canClosePurchase(saleCs1A, leadCs1OwnedBySale1A)).toBe(true);
      expect(canClosePurchase(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canClosePurchase(marketing, leadCs1OwnedBySale1A)).toBe(true);
      expect(canClosePurchase(saleCs1B, leadCs1OwnedBySale1A)).toBe(false);
    });
  });

  describe('canAssign', () => {
    it('marketing, super_admin, and admin (own branch) can assign', () => {
      expect(canAssign(marketing, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(superAdmin, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(adminCs1, leadCs1OwnedBySale1A)).toBe(true);
      expect(canAssign(adminCs2, leadCs1OwnedBySale1A)).toBe(false);
      expect(canAssign(saleCs1A, leadCs1OwnedBySale1A)).toBe(false);
    });
  });
});
