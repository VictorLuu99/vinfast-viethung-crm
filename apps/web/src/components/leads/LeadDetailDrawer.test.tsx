import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LeadDetailDrawer } from './LeadDetailDrawer';

const assignMutateAsyncMock = vi.fn(async () => ({ ok: true }));
const acceptMutateMock = vi.fn();

let mockUser: {
  id: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
} | null = null;

let mockSales: Array<{
  id: string;
  displayName: string;
  branchId: string | null;
  activeLeadCount: number;
}> = [];

let mockLeadDetail: {
  lead: {
    id: string;
    status: string;
    priority: string;
    assignedSaleId: string | null;
    branchId: string | null;
    saleNote: string | null;
    adminNote: string | null;
  };
  customer: { id: string; phone: string; fullName: string | null; area: string | null } | null;
  vehicleModelIds: string[];
  purchase: unknown;
  activities: unknown[];
} | null = null;

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      m: string,
    ) {
      super(m);
    }
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/useSales', () => ({
  useSalesWithLoad: () => ({
    data: { sales: mockSales },
    isLoading: false,
  }),
  useMarketingUsers: () => ({
    data: { users: [] },
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useLeads', () => ({
  useLeadDetail: () => ({
    data: mockLeadDetail,
    isLoading: false,
  }),
  useAcceptLead: () => ({
    mutate: acceptMutateMock,
    isPending: false,
  }),
  useAssignLead: () => ({
    mutate: vi.fn(),
    mutateAsync: assignMutateAsyncMock,
    isPending: false,
  }),
}));

// The lead status/note dialogs use their own hooks; we don't exercise them here.
vi.mock('./StatusChangePopover', () => ({
  StatusChangePopover: () => null,
}));
vi.mock('./ClosePurchaseDialog', () => ({
  ClosePurchaseDialog: () => null,
}));
vi.mock('./AddNoteDialog', () => ({
  AddNoteDialog: () => null,
}));
vi.mock('./EditLeadDialog', () => ({
  EditLeadDialog: () => null,
}));
vi.mock('./ActivityTimeline', () => ({
  ActivityTimeline: () => null,
}));

function makeLead(overrides: Partial<NonNullable<typeof mockLeadDetail>['lead']> = {}) {
  mockLeadDetail = {
    lead: {
      id: 'lead-1',
      status: 'contacted',
      priority: 'normal',
      assignedSaleId: null,
      branchId: 'cs1',
      saleNote: null,
      adminNote: null,
      ...overrides,
    },
    customer: { id: 'cu-1', phone: '0901111111', fullName: 'Khach A', area: null },
    vehicleModelIds: [],
    purchase: null,
    activities: [],
  };
}

describe('LeadDetailDrawer — assign Sale UI', () => {
  beforeEach(() => {
    assignMutateAsyncMock.mockClear();
    acceptMutateMock.mockClear();
    mockUser = null;
    mockSales = [];
    mockLeadDetail = null;
  });

  it('marketing + assignedSaleId=null: renders banner and "Gán Sale" button', () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    makeLead({ assignedSaleId: null });
    mockSales = [{ id: 's-a', displayName: 'Sale A', branchId: 'cs1', activeLeadCount: 2 }];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    expect(screen.getByText(/Lead này chưa có Sale phụ trách/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Gán Sale$/ })).toBeInTheDocument();
    // Select not yet visible
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('clicking "Gán Sale" reveals select + "Xác nhận" button', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    makeLead({ assignedSaleId: null });
    mockSales = [
      { id: 's-a', displayName: 'Sale A', branchId: 'cs1', activeLeadCount: 2 },
      { id: 's-b', displayName: 'Sale B', branchId: 'cs2', activeLeadCount: 5 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: /^Gán Sale$/ }));

    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Xác nhận$/ })).toBeInTheDocument();
  });

  it('selecting sale + clicking confirm calls useAssignLead.mutateAsync, then closes inline UI', async () => {
    mockUser = { id: 'u-mkt', role: 'marketing', branchId: null };
    makeLead({ assignedSaleId: null });
    mockSales = [
      { id: 's-a', displayName: 'Sale A', branchId: 'cs1', activeLeadCount: 2 },
      { id: 's-b', displayName: 'Sale B', branchId: 'cs2', activeLeadCount: 5 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: /^Gán Sale$/ }));

    const select = screen.getByRole('combobox') as HTMLSelectElement;
    await userEvent.selectOptions(select, 's-b');

    await userEvent.click(screen.getByRole('button', { name: /^Xác nhận$/ }));

    await waitFor(() => {
      expect(assignMutateAsyncMock).toHaveBeenCalledWith('s-b');
    });

    // After success the inline editor closes; "Gán Sale" button re-appears
    await waitFor(() => {
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Gán Sale$/ })).toBeInTheDocument();
    });
  });

  it('sale role: NEVER sees the assignment banner', () => {
    mockUser = { id: 'u-sale', role: 'sale', branchId: 'cs1' };
    makeLead({ assignedSaleId: null });
    mockSales = [{ id: 's-a', displayName: 'Sale A', branchId: 'cs1', activeLeadCount: 2 }];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    expect(screen.queryByText(/Lead này chưa có Sale phụ trách/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Gán Sale$/ })).not.toBeInTheDocument();
  });

  it('admin + branch has zero active sales: banner shows empty-state hint instead of select', async () => {
    mockUser = { id: 'u-adm', role: 'admin', branchId: 'cs1' };
    makeLead({ assignedSaleId: null, branchId: 'cs1' });
    // Sales exist but none in admin's branch — visibleSales will be empty after filtering.
    mockSales = [
      { id: 's-cs2-a', displayName: 'CS2 Sale A', branchId: 'cs2', activeLeadCount: 1 },
      { id: 's-cs3-a', displayName: 'CS3 Sale A', branchId: 'cs3', activeLeadCount: 0 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: /^Gán Sale$/ }));

    expect(
      screen.getByText(/Không có Sale active ở chi nhánh này\. Liên hệ Super Admin\./),
    ).toBeInTheDocument();
    // Empty-state replaces the select+confirm UI entirely.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Xác nhận$/ })).not.toBeInTheDocument();
  });

  it('already-assigned lead + admin: shows muted "Gán lại Sale" affordance, NOT yellow warning', () => {
    mockUser = { id: 'u-adm', role: 'admin', branchId: 'cs1' };
    makeLead({ assignedSaleId: 's-existing', branchId: 'cs1' });
    mockSales = [
      { id: 's-existing', displayName: 'Sale Existing', branchId: 'cs1', activeLeadCount: 4 },
      { id: 's-other', displayName: 'Sale Other', branchId: 'cs1', activeLeadCount: 2 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    // No alarming yellow banner for an already-assigned lead.
    expect(screen.queryByText(/Lead này chưa có Sale phụ trách/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Gán Sale$/ })).not.toBeInTheDocument();

    // The reassign affordance is present (rendered as a <button> for a11y).
    expect(screen.getByRole('button', { name: /^Gán lại Sale$/ })).toBeInTheDocument();
    // Select not yet visible until clicked.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('clicking "Gán lại Sale" reveals select; selecting + confirming calls mutateAsync with new saleId', async () => {
    mockUser = { id: 'u-adm', role: 'admin', branchId: 'cs1' };
    makeLead({ assignedSaleId: 's-existing', branchId: 'cs1' });
    mockSales = [
      { id: 's-existing', displayName: 'Sale Existing', branchId: 'cs1', activeLeadCount: 4 },
      { id: 's-new', displayName: 'Sale New', branchId: 'cs1', activeLeadCount: 1 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: /^Gán lại Sale$/ }));

    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Xác nhận$/ })).toBeInTheDocument();

    await userEvent.selectOptions(select, 's-new');
    await userEvent.click(screen.getByRole('button', { name: /^Xác nhận$/ }));

    await waitFor(() => {
      expect(assignMutateAsyncMock).toHaveBeenCalledWith('s-new');
    });

    // After success the inline editor closes; "Gán lại Sale" affordance re-appears.
    await waitFor(() => {
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Gán lại Sale$/ })).toBeInTheDocument();
    });
  });

  it('admin (branchId=cs1): only sees sales from own branch in dropdown', async () => {
    mockUser = { id: 'u-adm', role: 'admin', branchId: 'cs1' };
    makeLead({ assignedSaleId: null, branchId: 'cs1' });
    mockSales = [
      { id: 's-cs1-a', displayName: 'CS1 Sale A', branchId: 'cs1', activeLeadCount: 3 },
      { id: 's-cs2-a', displayName: 'CS2 Sale A', branchId: 'cs2', activeLeadCount: 1 },
      { id: 's-cs1-b', displayName: 'CS1 Sale B', branchId: 'cs1', activeLeadCount: 7 },
      { id: 's-cs3-a', displayName: 'CS3 Sale A', branchId: 'cs3', activeLeadCount: 0 },
    ];

    render(<LeadDetailDrawer leadId="lead-1" onClose={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: /^Gán Sale$/ }));

    const select = screen.getByRole('combobox') as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent ?? '');

    expect(optionTexts.some((t) => t.includes('CS1 Sale A'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('CS1 Sale B'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('CS2 Sale A'))).toBe(false);
    expect(optionTexts.some((t) => t.includes('CS3 Sale A'))).toBe(false);
  });
});
